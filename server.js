// RangeForge server: static hosting + optional CoinGecko Pro proxy.
// With COINGECKO_API_KEY set, /api/* proxies to CoinGecko Pro onchain API
// (key stays server-side). Without a key the browser calls CoinGecko's
// public GeckoTerminal API directly, so judges can run it instantly.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {dirname,extname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const PORT=process.env.PORT||8788, KEY=process.env.COINGECKO_API_KEY||'';
const PUB=join(dirname(fileURLToPath(import.meta.url)),'public');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.md':'text/markdown'};
http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://x');
    if(url.pathname.startsWith('/api/')){
      const path=url.pathname.slice(5);
      // Allowlist only the two endpoint shapes the app uses, so the proxy
      // (and a configured Pro key) cannot be driven to other API paths.
      if(!/^networks\/[a-z0-9_-]+\/(tokens|pools)\/[A-Za-z0-9]+\/(pools|ohlcv\/hour)$/.test(path)){
        res.writeHead(404,{'content-type':'application/json'});res.end(JSON.stringify({error:'not found'}));return;
      }
      const target=KEY?`https://pro-api.coingecko.com/api/v3/onchain/${path}${url.search}`
                      :`https://api.geckoterminal.com/api/v2/${path}${url.search}`;
      const r=await fetch(target,{headers:KEY?{'x-cg-pro-api-key':KEY,accept:'application/json'}:{accept:'application/json'}});
      res.writeHead(r.status,{'content-type':'application/json'});res.end(await r.text());return;
    }
    if(url.pathname==='/rpc'&&req.method==='POST'){
      let body='';for await(const ch of req){body+=ch;if(body.length>65536){res.writeHead(413);res.end('too large');return}}
      const r=await fetch('https://api.mainnet-beta.solana.com',{method:'POST',headers:{'content-type':'application/json'},body});
      res.writeHead(r.status,{'content-type':'application/json'});res.end(await r.text());return;
    }
    const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
    if(file.split('/').some(seg=>seg.startsWith('.'))){res.writeHead(404);res.end('not found');return}
    const fp=join(PUB,file);
    if(fp!==PUB&&!fp.startsWith(PUB+'/')){res.writeHead(404);res.end('not found');return}
    try{const body=await readFile(fp);
      res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'});res.end(body);
    }catch{res.writeHead(404);res.end('not found')}
  }catch(e){
    // Upstream/network failure must not kill the server: answer 502 and keep serving.
    console.error('request failed:',e&&e.message);
    if(!res.headersSent)res.writeHead(502,{'content-type':'application/json'});
    res.end(JSON.stringify({error:'upstream unavailable'}));
  }
}).listen(PORT,()=>console.log(`RangeForge http://localhost:${PORT} ${KEY?'(CoinGecko Pro mode)':'(public GeckoTerminal mode)'}`));
