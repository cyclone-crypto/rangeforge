// RangeForge server: static hosting + optional CoinGecko Pro proxy.
// With COINGECKO_API_KEY set, /api/* proxies to CoinGecko Pro onchain API
// (key stays server-side). Without a key the browser calls CoinGecko's
// public GeckoTerminal API directly, so judges can run it instantly.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,join} from 'node:path';
const PORT=process.env.PORT||8788, KEY=process.env.COINGECKO_API_KEY||'';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.md':'text/markdown'};
http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://x');
  if(url.pathname.startsWith('/api/')){
    const path=url.pathname.slice(5);
    const target=KEY?`https://pro-api.coingecko.com/api/v3/onchain/${path}${url.search}`
                    :`https://api.geckoterminal.com/api/v2/${path}${url.search}`;
    const r=await fetch(target,{headers:KEY?{'x-cg-pro-api-key':KEY,accept:'application/json'}:{accept:'application/json'}});
    res.writeHead(r.status,{'content-type':'application/json'});res.end(await r.text());return;
  }
  if(url.pathname==='/rpc'&&req.method==='POST'){
    let body='';for await(const ch of req)body+=ch;
    const r=await fetch('https://api.mainnet-beta.solana.com',{method:'POST',headers:{'content-type':'application/json'},body});
    res.writeHead(r.status,{'content-type':'application/json'});res.end(await r.text());return;
  }
  const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
  try{const body=await readFile(join('public',file));
    res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'});res.end(body);
  }catch{res.writeHead(404);res.end('not found')}
}).listen(PORT,()=>console.log(`RangeForge http://localhost:${PORT} ${KEY?'(CoinGecko Pro mode)':'(public GeckoTerminal mode)'}`));
