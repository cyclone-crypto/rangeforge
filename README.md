# RangeForge — Solana LP Range Planner

**Live demo:** https://cyclone-crypto.github.io/rangeforge/
**Track:** CoinGecko × Superteam "Long Tail" hackathon — Trading & Financial Markets
**Built:** 11 Dec 2026, during the hackathon, as a new standalone project (different project from our AI Agents track entry, per one-project-one-track).

LP tools usually advertise fee APR and bury impermanent loss. RangeForge does the opposite: pick any Solana token and it plans a concentrated-liquidity position with the risk left in — volatility-sized range, fee estimate with its assumptions printed next to it, a 7-day backtest of fees vs impermanent loss against simply HODLing the deposit, and an exact scenario table from −50% to +100%.

![SOL range plan](docs/screenshots/1-sol-range-plan.png)
![BONK range plan](docs/screenshots/2-bonk-range-plan.png)
![JUP range plan](docs/screenshots/3-jup-range-plan.png)

## What it does

1. **Ranks pools by traded volume, not reserve.** Reserve figures on Solana can be spoofed by worthless paired tokens (we found pools showing $1.8B "reserve" on $4M daily volume). RangeForge sorts by 24h volume, shows turnover (volume/reserve), and flags reserve ≫ volume pools.
2. **Sizes the range from realized volatility.** 7 days of hourly CoinGecko OHLCV → log-return volatility → auto range = ±1σ over your horizon (or pick ±5–40% manually).
3. **Exact concentrated-liquidity math** (Uniswap v3 / Orca Whirlpools model): deposit split, concentration factor vs full-range, position value and IL at any price. Verified against the classic full-range IL formula (r=2 → −5.72%).
4. **Fee estimate with assumptions attached.** Daily fees = pool volume × fee tier × your liquidity share, assuming the whole reserve competes inside your range (conservative), volume repeats, and price stays in range. Labelled as an estimate, never a yield promise.
5. **7-day backtest vs HODL.** Enter at the first hourly close, accrue fees only in in-range hours from real hourly volume, compare LP + fees against HODLing the deposit. Gas, entry/exit swap slippage and rebalancing costs are excluded — and the UI says so, because they all reduce the LP side.
6. **Scenario table.** LP value, HODL value, IL and in/out-of-range status at −50% … +100%.
7. **Pool comparison** for the same token across Orca / Raydium / Meteora and others: volume, reserve, turnover, full-range fee APR.
8. **Evidence ledger + exportable Markdown memo** so every number can be traced to its endpoint.

## How CoinGecko API is used

CoinGecko data drives every number: onchain token pools (`/networks/solana/tokens/{mint}/pools` — price, reserve, 24h volume, DEX) for pool ranking and comparison, and pool OHLCV (`/networks/solana/pools/{pool}/ohlcv/hour`, 168 hourly candles) for volatility, the price-path chart and the fee/IL backtest. Without a key it uses CoinGecko's public GeckoTerminal API so judges can run it instantly (including the hosted static demo); with a CoinGecko Analyst/Pro key in `.env`, the server proxies the Pro onchain API (`pro-api.coingecko.com/api/v3/onchain/...`) and the key never reaches the browser. "Data by CoinGecko API" attribution appears in the UI and every exported memo.

## How Solana is used

All pools, prices and volumes are Solana onchain DEX data. Every plan verifies the chosen pool account exists on Solana mainnet (`getAccountInfo`, showing the owning program — e.g. Orca Whirlpools) and records the current slot (`getSlot`) via Solana RPC, so the plan is anchored to a verifiable chain state.

## Run it

```bash
git clone https://github.com/cyclone-crypto/rangeforge
cd rangeforge
node server.js          # http://localhost:8788 — zero dependencies, Node ≥ 18
```

Optional Pro mode: copy `.env.example` to `.env`, set `COINGECKO_API_KEY`, and start with `node --env-file=.env server.js`. Never commit a real key.

Deep link: `/?mint=<mint>&auto=1`.

## Formulas

- Amounts in range [Pa, Pb] at price P, liquidity L: `x = L(1/√P − 1/√Pb)`, `y = L(√P − √Pa)`; outside the range the position is 100% one asset.
- Liquidity for capital V at entry: `L = V / (2√P − √Pa − P/√Pb)`.
- IL = LP value / HODL value − 1, HODL = the entry deposit held unchanged.
- Volatility: stdev of hourly log returns, annualized ×√(24·365); auto half-width = σ_hourly·√(24·days) in log terms.
- Backtest fees per hour = hourly volume × fee tier × L_user/(L_user + L_pool), in-range hours only; L_pool assumes the full reserve sits in the same range (conservative share).

## Honest limitations

Fee tier is user-selected (CoinGecko pool data doesn't expose every pool's tier); future volume, competing liquidity and price path will differ from the backtest; no gas/slippage/rebalance costs; estimates are not financial advice and no profit is promised or implied.
