# Superteam submission pack — Long Tail, Trading & Financial Markets track

- **Deadline:** 15 Dec 2026, 23:59 UTC (16 Dec 06:59 WIB). Results 22 Dec.
- **Listing:** https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/
- **Prizes (USDC):** 1st $3,000 · 2nd $2,000 · 3rd $1,250 (+ CoinGecko API plans; 4th/5th plan only)
- **Status 11 Dec:** built, tested live, repo public, live demo up. NOT yet submitted — Tuan submits.

## Copy-paste fields (send one at a time to Tuan, links without https:// prefix)

### Link to Your Submission
cyclone-crypto.github.io/rangeforge/

### Tweet Link
(to fill after Tuan posts the demo video on X)

### Public GitHub repository
github.com/cyclone-crypto/rangeforge

### Demo video
(same X post link as Tweet Link)

### Project name and one-line pitch
RangeForge — Solana LP Range Planner: pick a token and it ranks real CoinGecko pools by traded volume, sizes a concentrated-liquidity range from 7-day volatility, and backtests fees vs impermanent loss against HODL, with every assumption labelled.

### What role does CoinGecko API play in your project?
CoinGecko data drives every number: onchain token pools (price, reserve, 24h volume, DEX) for pool ranking and cross-DEX comparison, and 168 hourly pool OHLCV candles for realized volatility, the price-path chart and the fee-vs-IL backtest. Pools are ranked by traded volume, not reserve, and reserve-inflated pools are flagged. With an Analyst key the server proxies the CoinGecko Pro onchain API; without one it falls back to CoinGecko's public GeckoTerminal API so judges can run it instantly, including the hosted static demo.

### How does your project use Solana?
All pools, prices and volumes are Solana onchain DEX data (Orca, Raydium, Meteora and others). Every plan verifies the chosen pool account on Solana mainnet via RPC getAccountInfo (showing the owning program) and records the current slot, anchoring the plan to verifiable chain state.

### Team members' X handles
@vectorwaveX

### Any feedback on building with CoinGecko API?
Pool OHLCV with hourly volume made a real fee-vs-IL backtest possible, and the public CORS-friendly path let the hosted demo run instantly for judges. Exposing each pool's fee tier in pool data would remove the one manual input.

### Anything Else?
Screenshots and the demo video file are also in the repo under docs/. Built during the hackathon as a new standalone project, different from our AI Agents track entry.

## X post text (<280 chars, safe, no profit promise)
Built RangeForge for the @coingecko_api × @superteam hackathon: a Solana LP range planner that ranks pools by real volume, sizes ranges from volatility, and backtests fees vs impermanent loss against HODL.

Live: https://cyclone-crypto.github.io/rangeforge/
