const $=id=>document.getElementById(id);
const GT=location.hostname.endsWith('github.io')?'https://api.geckoterminal.com/api/v2':'/api';
const RPC=location.hostname.endsWith('github.io')?'https://api.mainnet-beta.solana.com':'/rpc';
const fmt$=v=>{const a=Math.abs(v);const s=v<0?'-$':'$';if(a>=1e9)return s+(a/1e9).toFixed(2)+'B';if(a>=1e6)return s+(a/1e6).toFixed(2)+'M';if(a>=1e3)return s+(a/1e3).toFixed(1)+'k';return s+a.toFixed(2)};
const fmtP=v=>v>=1?'$'+v.toFixed(4):'$'+v.toPrecision(4);
const fmtAmt=v=>{const a=Math.abs(v);if(a>=1e9)return (v/1e9).toFixed(2)+'B';if(a>=1e6)return (v/1e6).toFixed(2)+'M';if(a>=1e3)return Math.round(v).toLocaleString('en-US');return v.toPrecision(4)};
const pct=(v,d=2)=>(v*100).toFixed(d)+'%';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function getJSON(u){const r=await fetch(u,{headers:{accept:'application/json'}});if(!r.ok)throw new Error('HTTP '+r.status+' '+u);return r.json()}
async function rpc(method,params){const r=await fetch(RPC,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});const j=await r.json();if(j.error)throw new Error(j.error.message);return j.result}

// --- Concentrated-liquidity math (Uniswap v3 / Orca Whirlpools model) ---
// Position in [Pa,Pb], price P = quote per base. Liquidity L, amounts:
// x = L(1/sqrt(P) - 1/sqrt(Pb)), y = L(sqrt(P) - sqrt(Pa)) inside range.
function amounts(L,P,Pa,Pb){
  if(P<=Pa)return{x:L*(1/Math.sqrt(Pa)-1/Math.sqrt(Pb)),y:0};
  if(P>=Pb)return{x:0,y:L*(Math.sqrt(Pb)-Math.sqrt(Pa))};
  return{x:L*(1/Math.sqrt(P)-1/Math.sqrt(Pb)),y:L*(Math.sqrt(P)-Math.sqrt(Pa))};
}
function valueAt(L,P,Pa,Pb){const a=amounts(L,P,Pa,Pb);return a.x*P+a.y}
function liquidityForCapital(V,P,Pa,Pb){
  // V = L * (2sqrt(P) - sqrt(Pa) - P/sqrt(Pb)) at entry price P inside range
  return V/(2*Math.sqrt(P)-Math.sqrt(Pa)-P/Math.sqrt(Pb));
}
function stdev(a){if(a.length<2)return 0;const m=a.reduce((s,x)=>s+x,0)/a.length;return Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/(a.length-1))}

let lastMemo='',planSeq=0;
function isPubkey(s){const A='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';let n=0n;for(const c of s){const i=A.indexOf(c);if(i<0)return false;n=n*58n+BigInt(i)}let bytes=0;while(n>0n){bytes++;n>>=8n}let zeros=0;while(zeros<s.length&&s[zeros]==='1')zeros++;return bytes+zeros===32}
async function plan(){
  const mint=$('mint').value.trim();
  const seq=++planSeq;
  const capIn=parseFloat($('capital').value);const capital=Number.isFinite(capIn)?Math.min(1e12,Math.max(10,capIn)):1000;
  const feeIn=parseFloat($('fee').value), fee=Number.isFinite(feeIn)&&feeIn>0&&feeIn<0.1?feeIn:0.0005;
  const daysIn=parseInt($('days').value), days=Number.isFinite(daysIn)&&daysIn>0&&daysIn<=365?daysIn:30;
  const out=$('out');
  if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)||!isPubkey(mint)){out.innerHTML='<p class="err">Paste a valid Solana mint address first.</p>';return}
  out.innerHTML='<p class="muted">Fetching CoinGecko pools, 7-day OHLCV and Solana RPC…</p>';
  try{
    const poolsRes=await getJSON(`${GT}/networks/solana/tokens/${mint}/pools?page=1`);
    let pools=(poolsRes.data||[]).map(p=>({addr:p.attributes?.address,name:p.attributes?.name||'pool',dex:p.relationships?.dex?.data?.id||'unknown',
      isBase:String(p.relationships?.base_token?.data?.id||'').endsWith(mint),
      reserve:Math.max(0,parseFloat(p.attributes?.reserve_in_usd)||0),vol24:parseFloat(p.attributes?.volume_usd?.h24)||0,
      price:parseFloat(p.attributes?.base_token_price_usd)||0,chg24:parseFloat(p.attributes?.price_change_percentage?.h24)||0}))
      .filter(p=>p.addr&&p.price>0&&p.vol24>0).sort((a,b)=>b.vol24-a.vol24);
    if(!pools.length)throw new Error('No traded pools found for this mint on CoinGecko.');
    // Price/range math is for the pool's BASE token. Prefer pools where the
    // pasted mint IS the base token; otherwise (e.g. USDC, always quote-side)
    // the plan would silently show another token's price as if it were the mint's.
    const basePools=pools.filter(p=>p.isBase);
    const pool=(basePools.length?basePools:pools)[0];
    const quoteSide=!pool.isBase, baseSym=String(pool.name).split('/')[0].trim()||'base token';
    const [ohlcvRes,slot,acct]=await Promise.all([
      getJSON(`${GT}/networks/solana/pools/${pool.addr}/ohlcv/hour?aggregate=1&limit=168&currency=usd`),
      rpc('getSlot',[]).catch(()=>null),
      rpc('getAccountInfo',[pool.addr,{encoding:'base64'}]).catch(()=>null)
    ]);
    if(seq!==planSeq)return; // a newer plan superseded this one
    const candles=(ohlcvRes.data?.attributes?.ohlcv_list||[]).slice().reverse()
      .filter(c=>Number.isFinite(c[4])&&c[4]>0); // oldest first [ts,o,h,l,c,vol], valid closes only
    if(candles.length<2)throw new Error('Not enough price history for this pool yet (need at least 2 hourly candles).');
    const closes=candles.map(c=>c[4]);
    const rets=[];for(let i=1;i<closes.length;i++)rets.push(Math.log(closes[i]/closes[i-1]));
    const sigmaH=stdev(rets), sigmaAnn=sigmaH*Math.sqrt(24*365);
    const P=pool.price;
    let half; const w=$('width').value;
    if(w==='auto'){half=Math.max(0.001,Math.min(0.9,(Number.isFinite(sigmaH)?sigmaH:0)*Math.sqrt(24*days)))}else{const hw=parseFloat(w);half=Number.isFinite(hw)&&hw>0&&hw<=2?hw:0.1} // floor: flat/stable pools must not give a zero-width range (division by zero)
    const Pa=P*Math.exp(-half), Pb=P*Math.exp(half);
    const L=liquidityForCapital(capital,P,Pa,Pb);
    const entry=amounts(L,P,Pa,Pb);
    const conc=2*Math.sqrt(P)/(2*Math.sqrt(P)-Math.sqrt(Pa)-P/Math.sqrt(Pb));
    // Pool liquidity in same range (conservative: assumes whole reserve competes in-range)
    const Lpool=pool.reserve>0?liquidityForCapital(pool.reserve,P,Pa,Pb):0;
    const share=L/(L+Lpool);
    // Backtest over the same 7 days: enter at first close, range around entry, accrue hourly fees in-range
    const P0=closes[0], Pa0=P0*Math.exp(-half), Pb0=P0*Math.exp(half);
    const L0=liquidityForCapital(capital,P0,Pa0,Pb0), e0=amounts(L0,P0,Pa0,Pb0);
    const Lpool0=pool.reserve>0?liquidityForCapital(pool.reserve,P0,Pa0,Pb0):0;
    const share0=L0/(L0+Lpool0);
    let fees=0,inRange=0;
    for(const c of candles){const pc=c[4];if(pc>=Pa0&&pc<=Pb0){inRange++;fees+=Math.max(0,Number.isFinite(c[5])?c[5]:0)*fee*share0}}
    const Pend=closes[closes.length-1];
    const lpEnd=valueAt(L0,Pend,Pa0,Pb0), hodlEnd=e0.x*Pend+e0.y;
    const il=lpEnd/hodlEnd-1, net=lpEnd+fees, netVsHodl=net/hodlEnd-1;
    // Forward fee estimate (labelled assumption: vol24 repeats, share constant)
    const feeDay=pool.vol24*fee*share, feeHorizon=feeDay*days;
    const feeAPR=feeDay*365/capital;
    // Scenarios
    const moves=[-0.5,-0.3,-0.2,-0.1,0,0.1,0.2,0.3,0.5,1.0];
    const scen=moves.map(m=>{const p=P*(1+m),v=valueAt(L,p,Pa,Pb),h=entry.x*p+entry.y;
      return{m,p,v,h,il:v/h-1,inR:p>=Pa&&p<=Pb}});
    const turnover=pool.reserve>0?pool.vol24/pool.reserve:0;
    const inflated=pool.reserve>0&&pool.vol24>0&&pool.reserve/pool.vol24>100;
    const poolRows=pools.slice(0,5).map((p,i)=>{
      const t=p.reserve>0?p.vol24/p.reserve:0;
      const apr=p.reserve>0?p.vol24*fee*365/p.reserve:0;
      const flag=(p.reserve/p.vol24>100?' <span class="warn">⚠ reserve ≫ volume</span>':'')+(p.isBase?'':' <span class="warn">(mint is quote side)</span>');
      return `<tr><td>${p===pool?'▶ ':''}${esc(p.name)}<br><span class="muted">${esc(p.dex)}</span>${flag}</td><td>${fmt$(p.vol24)}</td><td>${fmt$(p.reserve)}</td><td>${t.toFixed(2)}×/day</td><td>${pct(apr,1)}</td></tr>`}).join('');
    const scenRows=scen.map(s=>`<tr><td>${s.m>0?'+':''}${pct(s.m,0)}</td><td>${fmtP(s.p)}</td><td>${fmt$(s.v)}</td><td>${fmt$(s.h)}</td><td class="${s.il<-0.001?'neg':'muted'}">${pct(s.il)}</td><td>${s.inR?'<span class="pos">in range</span>':'<span class="warn">out — earns 0 fees</span>'}</td></tr>`).join('');
    lastMemo=`# RangeForge LP plan — ${pool.name} (${pool.dex})\n${quoteSide?'NOTE: pasted mint is the QUOTE side of this pool; price/range below are for the base token ('+baseSym+'), not the pasted mint.\n':''}Pool ${pool.addr} · Solana slot ${slot??'n/a'} · Data by CoinGecko API\nPrice ${fmtP(P)} · Range ${fmtP(Pa)} – ${fmtP(Pb)} (±${pct(half,1)} log) · Capital ${fmt$(capital)} · Fee tier ${pct(fee)}\n7d realized vol ${pct(sigmaAnn,0)} annualized · Concentration ${conc.toFixed(2)}× vs full range\nEst. fees ${fmt$(feeDay)}/day (${pct(feeAPR,1)} APR) IF 24h volume repeats and share stays constant — not a promise.\nBacktest 7d: LP ${fmt$(lpEnd)} + fees ${fmt$(fees)} = ${fmt$(net)} vs HODL ${fmt$(hodlEnd)} (${pct(netVsHodl)}), IL ${pct(il)}, in-range ${pct(inRange/candles.length,0)} of hours.\nAssumptions: whole pool reserve competes in-range (conservative); no gas/slippage/rebalance costs; past volume ≠ future volume.`;
    out.innerHTML=`
    <div class="grid">
      <div class="card"><h3>${esc(pool.name)} · ${esc(pool.dex)}</h3>
        ${quoteSide?'<p class="warn">⚠ Your mint is the <b>quote</b> side of this pool — the price and range below are for the base token ('+esc(baseSym)+'), not for the mint you pasted. Paste the base token mint for its own plan.</p>':''}
        <div class="big">${fmtP(P)}</div>
        <p class="muted">24h volume ${fmt$(pool.vol24)} · reserve ${fmt$(pool.reserve)} · turnover ${turnover.toFixed(2)}×/day · 24h ${pool.chg24>=0?'+':''}${pool.chg24.toFixed(2)}%</p>
        ${inflated?'<p class="warn">⚠ Reserve is ≫100× daily volume — likely inflated/spoofed. Pools are ranked by traded volume, never by reserve.</p>':''}
        <p class="mono">pool ${esc(pool.addr)}<br>Solana slot ${esc(String(slot??'unavailable'))} · pool account ${acct&&acct.value&&acct.value.owner?'verified on mainnet ('+esc(String(acct.value.owner).slice(0,8))+'… owner)':'not verified'}</p></div>
      <div class="card"><h3>Suggested range (${w==='auto'?'auto 1σ':'manual'} · ${days}d horizon)</h3>
        <div class="big">${fmtP(Pa)} – ${fmtP(Pb)}</div>
        <p class="muted">±${pct(half,1)} in log terms · 7d realized volatility ${pct(sigmaAnn,0)} annualized (hourly closes, n=${closes.length})</p>
        <p>Deposit split at entry: <b>${fmtAmt(entry.x)} ${esc(baseSym)}</b> + <b>${fmt$(entry.y)} quote</b> · concentration <b>${conc.toFixed(2)}×</b> vs full-range</p>
        <p class="muted">Outside the range the position is 100% one asset and earns zero fees.</p></div>
      <div class="card"><h3>Fee estimate — assumptions attached</h3>
        <div class="big">${fmt$(feeDay)}<span class="muted" style="font-size:18px">/day</span></div>
        <p>≈ ${fmt$(feeHorizon)} over ${days} days · ${pct(feeAPR,1)} APR on ${fmt$(capital)}</p>
        <p class="muted">IF 24h volume (${fmt$(pool.vol24)}) repeats daily, fee tier is ${pct(fee)}, price stays in range, and your liquidity share (${pct(share,3)}) holds. Assumes the whole reserve competes inside your range — conservative. Future volume will differ; this is not a yield promise.</p></div>
      <div class="card"><h3>7-day backtest vs HODL</h3>
        <table><tr><td>Entry → exit price</td><td>${fmtP(P0)} → ${fmtP(Pend)}</td></tr>
        <tr><td>LP position value</td><td>${fmt$(lpEnd)}</td></tr>
        <tr><td>Fees accrued (in-range hours)</td><td class="pos">+${fmt$(fees)}</td></tr>
        <tr><td><b>LP + fees</b></td><td><b>${fmt$(net)}</b></td></tr>
        <tr><td>HODL the deposit</td><td>${fmt$(hodlEnd)}</td></tr>
        <tr><td>Impermanent loss</td><td class="${il<0?'neg':'pos'}">${pct(il)}</td></tr>
        <tr><td><b>Net vs HODL</b></td><td class="${netVsHodl<0?'neg':'pos'}"><b>${pct(netVsHodl)}</b></td></tr>
        <tr><td>Time in range</td><td>${pct(inRange/candles.length,0)} of ${candles.length} hours</td></tr></table>
        <p class="muted">Real hourly OHLCV + volume from CoinGecko. Excludes gas, swap slippage to enter/exit, and rebalancing costs — all of which reduce the LP side.</p></div>
    </div>
    <div class="grid">
      <div class="card"><h3>Price path (7d hourly) and your range band</h3><canvas id="chart" width="1000" height="440"></canvas>
      <p class="muted">Band = suggested range around current price. Candles outside it would have earned no fees.</p></div>
      <div class="card"><h3>Same token, top pools by volume</h3>
      <table><tr><th>Pool</th><th>Vol 24h</th><th>Reserve</th><th>Turnover</th><th>Fee APR*</th></tr>${poolRows}</table>
      <p class="muted">*Full-range fee APR at selected tier = vol24 × fee × 365 / reserve. Inflated reserves make this look artificially low — another reason to rank by volume.</p></div>
    </div>
    <div class="card" style="margin-top:14px"><h3>Scenario table — position vs HODL if price moves</h3>
      <table><tr><th>Move</th><th>Price</th><th>LP value</th><th>HODL value</th><th>IL</th><th>Status</th></tr>${scenRows}</table>
      <p class="muted">Exact concentrated-liquidity formulas, no fees added. IL is worst exactly when the move is largest — fees must outrun it.</p>
      <button class="ghost" id="copyMemo">Copy plan memo (Markdown)</button> <span id="copied" class="muted"></span></div>
    <div class="card" style="margin-top:14px"><h3>Evidence ledger</h3><table>
      <tr><td>Pools, price, volume, reserve</td><td>CoinGecko GeckoTerminal <span class="mono">/networks/solana/tokens/${esc(mint.slice(0,8))}…/pools</span></td></tr>
      <tr><td>Hourly OHLCV (7d, ${candles.length} candles)</td><td>CoinGecko GeckoTerminal <span class="mono">/networks/solana/pools/${esc(String(pool.addr).slice(0,8))}…/ohlcv/hour</span></td></tr>
      <tr><td>Pool account + slot</td><td>Solana mainnet RPC getAccountInfo / getSlot</td></tr>
      <tr><td>Range, IL, fees, backtest</td><td>Computed in your browser from the above — formulas in README</td></tr></table></div>`;
    drawChart(closes,Pa,Pb);
    $('copyMemo').onclick=async()=>{try{await navigator.clipboard.writeText(lastMemo);$('copied').textContent='Copied.'}catch{$('copied').textContent='Copy failed — clipboard unavailable in this browser.'}};
  }catch(e){if(seq===planSeq)out.innerHTML='<p class="err">'+esc(e.message)+'</p>'}
}
function drawChart(closes,Pa,Pb){
  const c=$('chart');if(!c)return;const x=c.getContext('2d'),W=c.width,H=c.height;
  const lo=Math.min(...closes,Pa)*0.99,hi=Math.max(...closes,Pb)*1.01;
  const Y=v=>H-((v-lo)/(hi-lo))*H, X=i=>i/(closes.length-1)*W;
  x.fillStyle='rgba(245,158,11,.14)';x.fillRect(0,Y(Pb),W,Y(Pa)-Y(Pb));
  x.strokeStyle='#f59e0b';x.setLineDash([6,6]);[Pa,Pb].forEach(v=>{x.beginPath();x.moveTo(0,Y(v));x.lineTo(W,Y(v));x.stroke()});x.setLineDash([]);
  x.strokeStyle='#3ddc97';x.lineWidth=2.5;x.beginPath();
  closes.forEach((v,i)=>i?x.lineTo(X(i),Y(v)):x.moveTo(X(i),Y(v)));x.stroke();
  x.fillStyle='#93a4bd';x.font='22px system-ui';
  x.fillText(fmtP(hi),8,26);x.fillText(fmtP(lo),8,H-10);
}
$('go').onclick=plan;
document.querySelectorAll('.chip').forEach(ch=>ch.onclick=()=>{$('mint').value=ch.dataset.mint;plan()});
const q=new URLSearchParams(location.search);
if(q.get('mint')){$('mint').value=q.get('mint');if(q.get('auto'))plan()}
