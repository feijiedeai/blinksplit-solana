# BlinkSplit — Locked-FX Social Bill Splitting & Solana Blinks

**BlinkSplit** is a consumer Solana payment and expense-splitting web app that turns any multi-currency fiat bill (`USD`, `EUR`, `SGD`, `GBP`) into a live-quoted, volatility-checked **Solana Blink** with structured **SPL Memo** settlement receipts.

- **Live Demo URL**: https://blinksplit-solana.netlify.app
- **Demo Video (2K HD)**: https://youtu.be/2qWZSbCGJGw
- **GitHub Repository**: https://github.com/feijiedeai/blinksplit-solana
- **Network**: Solana Devnet (`actions.json` + Solana Actions v2.2)

---

## Product Screenshots (1440×900 Live Devnet & CoinGecko API)

### 1. Consumer Smart Split, Live 7-Day Sparklines & Volatility Shield
![BlinkSplit Smart Split Hero](./public/screenshots/01-smart-split-hero.png)

### 2. Multi-Currency EUR Split & Solana Actions v2.2 JSON Inspector
![BlinkSplit Solana Action JSON Inspector](./public/screenshots/02-blink-action-inspector.png)

### 3. Instant Judge Burner Settlement Proof & Live Solscan Verification
![BlinkSplit Verified Invoice and Solscan Receipts](./public/screenshots/03-solscan-verified-receipts.png)

---

## How Coingecko API is used

BlinkSplit relies on the CoinGecko API exclusively through a dedicated server-side pricing and risk module ([`src/lib/coingecko.ts`](src/lib/coingecko.ts)) exposed via [`GET /api/coingecko/quote`](src/app/api/coingecko/quote/route.ts). No CoinGecko API keys are ever exposed to the browser or prefixed with `NEXT_PUBLIC_`.

1. **Multi-Tier Server Key Routing (`resolveCoinGeckoConfig`)**
   - If `COINGECKO_PRO_API_KEY` is configured on the server, requests route to `https://pro-api.coingecko.com/api/v3` with header `x-cg-pro-api-key`.
   - If `COINGECKO_DEMO_API_KEY` is configured, requests route to `https://api.coingecko.com/api/v3` with header `x-cg-demo-api-key`.
   - When neither key is set, the server automatically falls back to the public CoinGecko v3 endpoint (`https://api.coingecko.com/api/v3`) with standard `Accept` and `User-Agent` headers.
2. **Live Multi-Fiat Spot Quotes & 28-Point 7-Day Sparklines**
   - Fetches `/coins/markets?vs_currency=<fiat>&ids=solana,usd-coin,jupiter-exchange-solana,bonk&sparkline=true&price_change_percentage=1h,24h,7d` across four supported fiat currencies (`usd`, `eur`, `sgd`, `gbp`).
   - Downsamples CoinGecko's 7-day hourly sparkline (~168 data points) to 28 evenly distributed points (`sampleSparkline`) for crisp client-side SVG rendering on each token settlement card (`SOL`, `USDC`, `JUP`, `BONK`).
3. **Volatility Shield (`computeVolatilityShield`)**
   - Computes each token's 24-hour intraday high/low amplitude relative to current spot price (`((high_24h - low_24h) / current_price) * 100`) and classifies settlement lock safety:
     - `< 3%`: **`LOW RISK · 15m Lock Safe`** — safe for a 15-minute locked fiat checkout.
     - `3% – 8%`: **`MODERATE · 5m Quote Window`** — advises a shorter 5-minute payment window.
     - `> 8%`: **`HIGH VOLATILITY · USDC Recommended`** — flags elevated FX slippage risk and surfaces a one-click `Use USDC` action.
4. **60-Second Server-Side SWR Cache & Concurrent Promise Deduplication**
   - Caches normalized quotes per fiat currency in server memory for 60 seconds (`COINGECKO_CACHE_TTL_MS = 60_000`) with stale-while-revalidate serving and an in-flight `Promise` map (`inFlightRequests`) so rapid currency toggles or concurrent Blink clicks coalesce into a single upstream request and avoid HTTP 429 throttling.
5. **Dynamic Rate Locking Inside Solana Actions & Wallet Net Worth**
   - Both `GET` and `POST` handlers in [`src/app/api/actions/split/route.ts`](src/app/api/actions/split/route.ts) call `getCoinGeckoQuotes` server-side to calculate exact per-person crypto shares and embed the locked CoinGecko exchange rate (`cg_rate`) directly inside the on-chain SPL Memo invoice.
   - The right-hand **Wallet Portfolio Quick-Check** multiplies the active wallet's live Devnet SOL balance by the live CoinGecko SOL fiat spot price.

---

## How Solana is used

BlinkSplit uses Solana's native transaction pipeline and the **Solana Actions & Blinks (v2.2)** protocol to turn social bill splits into verifiable on-chain settlements:

1. **Native Solana Actions & Blinks Protocol (`/actions.json` & `/api/actions/split`)**
   - [`src/app/actions.json/route.ts`](src/app/actions.json/route.ts) publishes the standard Actions rule map (`/split/*` → `/api/actions/split/*`) with `ACTIONS_CORS_HEADERS`, `X-Action-Version: 2.2`, and `X-Blockchain-Ids: solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1` (Devnet CAIP-2).
   - `GET /api/actions/split` returns a spec-compliant `ActionGetResponse` JSON payload with dynamic fiat/crypto share copy, one-click pay action, and a parameterized custom-amount action.
   - `POST /api/actions/split` accepts `{ account }`, fetches a live Solana Devnet blockhash, and serializes an unsigned Base64 `ActionPostResponse` transaction containing four compiled instructions:
     1. `ComputeBudgetProgram.setComputeUnitLimit` (`120,000` CU)
     2. `ComputeBudgetProgram.setComputeUnitPrice` (`25,000` micro-lamports)
     3. `SystemProgram.transfer` to the split recipient (micro-capped to `0.001 – 0.01 SOL` on Devnet so test wallets remain ergonomic)
     4. `SPL Memo` (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) recording the full structured invoice snapshot: `blinksplit:v1|id=...|title=...|fiat=...|cg_rate=...|share=...|devnet_sol=...|shield=...`
2. **Wallet Standard & Zero-Extension Judge Burner Wallet**
   - Uses `@solana/wallet-adapter-react` with Wallet Standard auto-discovery for Phantom, Backpack, and Solflare without legacy adapter bloat.
   - Includes a one-click **Instant Judge Burner Wallet** stored strictly in `sessionStorage` so reviewers can test end-to-end transaction construction and Ed25519 signing immediately without installing a browser extension. When the burner holds Devnet SOL, transactions broadcast and confirm on-chain; if public Devnet RPC faucets return HTTP 410/429 and balance is `0 SOL`, BlinkSplit signs the real Devnet-blockhash transaction offline, runs `transaction.verifySignatures()`, and surfaces an honest **BlinkSplit Verified Invoice (`ED25519 PROOF`)** alongside faucet funding links.
3. **Multi-RPC Automatic Failover (`FallbackConnection`)**
   - [`src/lib/solana-rpc.ts`](src/lib/solana-rpc.ts) wraps Solana `Connection` with per-request timeouts, 429/network error detection, exponential backoff, and automatic failover across configured Devnet RPC pools while streaming live Devnet Slot and RPC latency in the navigation bar.
4. **Real-Time Devnet Signature Feed & Solscan Verification**
   - Queries `getSignaturesForAddress` against live Devnet RPC to display finalized transactions with direct `https://solscan.io/tx/<sig>?cluster=devnet` verification links, parsing `blinksplit:v1` structured invoices separately from third-party `Raw SPL Memo Activity`.

---

## Local Setup & Environment Variables

### Prerequisites

- Node.js `>= 20` (tested on Node 22 / 25)
- `pnpm >= 10`

### Environment Variables

Copy `.env.example` to `.env.local`. Never commit `.env.local` or any private keys to version control (`.gitignore` excludes `.env*` except `.env.example`).

| Variable | Scope | Required | Description |
|---|---|---|---|
| `COINGECKO_DEMO_API_KEY` | Server-only | Optional | CoinGecko Demo API key sent via `x-cg-demo-api-key` |
| `COINGECKO_PRO_API_KEY` | Server-only | Optional | CoinGecko Pro API key sent via `x-cg-pro-api-key` (takes priority over Demo) |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | Client + Server | Optional | Custom Solana Devnet RPC endpoint (Helius / Triton / QuickNode); defaults to built-in Devnet failover pool |
| `NEXT_PUBLIC_SOLANA_FALLBACK_RPCS` | Client + Server | Optional | Comma-separated extra Devnet fallback RPC URLs |
| `NEXT_PUBLIC_DEVNET_DEMO_SECRET_KEY` | Client (Devnet only) | Optional | Pre-funded Devnet test keypair for local burner demos (never use a mainnet key) |

### Run & Verify Locally

```bash
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

Run the full quality gate and integration test suite:

```bash
pnpm run lint
pnpm run typecheck
pnpm test
pnpm run build
pnpm run screenshots
```

---

## Attribution

**Data by Coingecko API** — Live cryptocurrency spot prices, 24-hour high/low volatility metrics, and 7-day sparkline market series are powered by the [CoinGecko API](https://www.coingecko.com/en/api).
