# ApeCheck — Check a Solana Token Before You Buy

**Long Tail: a CoinGecko API Hackathon on Solana — Track: Consumer Apps**

Paste a Solana token address → get a verdict **Safe / Caution / Avoid** +
a 0–100 score + plain-language reasons (liquidity, pool age, mint/freeze
authority, holder concentration, sell pressure) — complete with numbers and
source links. Free, no login, no wallet.

- **Live demo:** https://apecheck-three.vercel.app/
- **Demo video (≤3 minutes):** https://www.youtube.com/watch?v=1sNvk4W-GUY
- **Built by:** ardi ketong

> Not financial advice. A verdict is a summary of the CoinGecko data
> available at check time — always do your own research before buying.

---

## How to use

1. Open the app, paste a Solana token address (base58, 32–44 characters).
2. Click **Check token**. The verdict + score + per-factor reasons appear
   within seconds.
3. Click **Copy verdict link** to share `/v/<mint>` — anyone opening that
   link gets a fresh live check, no login.
4. No address handy? Click **try an example**: SOL, BONK, or USDC.

The homepage also shows the Solana pools currently trending (live CoinGecko
data, no API key needed) — click one to check its verdict.

## Setup

```bash
npm install
cp .env.example .env   # then fill in COINGECKO_API_KEY (see below)
npm run dev            # http://localhost:5173
npm run build          # production build (tsc + vite)
```

### CoinGecko API key (Analyst plan)

CoinGecko onchain endpoints are **Pro-only** and need an Analyst key from
the hackathon API access form (fill by **13 Dec 2026 06:59 WIB** / 12 Dec
23:59 UTC; the key arrives by email, active until 31 Dec 2026).

```bash
# .env (NEVER commit this file)
COINGECKO_API_KEY=<your-analyst-key-here>
```

On Vercel: set `COINGECKO_API_KEY` in Project Settings → Environment
Variables (Production), then re-deploy.

**Without a key, the app still runs in fixture/dev mode** (see below) —
the proxy answers `503 NO_API_KEY` with a clear message instead of
crashing, and the UI uses sample data for the SOL / BONK / USDC tokens,
clearly labelled "sample data (fixture) — not live data".

### Deploy (Vercel)

```bash
npx vercel --prod
```

`vercel.json` already contains a rewrite so verdict links `/v/<mint>` open
as an SPA. Do not deploy without `COINGECKO_API_KEY` if you want live
verdicts; without a key, only the trending list + example fixtures work.

## How CoinGecko API is used

The CoinGecko API is the heart of ApeCheck — remove the API and the app
cannot give a verdict. **All CoinGecko calls go through one serverless
proxy (`api/check.ts`)**; the key lives only in the server environment and
never touches client code or the repo.

| Data used | CoinGecko endpoint | For factor |
|---|---|---|
| Token Info: `mint_authority`, `freeze_authority`, `is_honeypot`, `gt_score`, `holders.distribution_percentage` (top_10), `developer_holding_percentage`, `holders.count` | `GET /onchain/networks/solana/tokens/{address}/info` | Mint/freeze authority, holder concentration |
| Token Data: price, `fdv_usd`, `market_cap_usd`, supply | `GET /onchain/networks/solana/tokens/{address}` | Key numbers on the verdict card |
| Pools per token: largest pool (`reserve_in_usd`, `pool_created_at`, `volume_usd.h24`, `price_change_percentage.h24`, `transactions.h24` buys/sells) | `GET /onchain/networks/solana/tokens/{address}/pools` | Liquidity, pool age, sell pressure |
| Top holders per address | `GET /onchain/networks/solana/tokens/{address}/top_holders` | Holder concentration (supplement to /info) |
| SOL price | `GET /simple/price?ids=solana&vs_currencies=usd` | wSOL price (special case, see below) |
| Trending Solana pools | `GET /onchain/networks/solana/trending_pools` | Homepage discovery — **works without a key** |

**Important correction from the smoke test (3 Dec 2026):** the security
fields (`mint_authority`, `freeze_authority`, `is_honeypot`, `gt_score`,
holder distribution) are **NOT** on `/tokens/{address}` ("Token Data" —
price/supply/volume only). They live on the **`/info`** variant. Using
the wrong endpoint silently loses the most important verdict factor —
the ApeCheck proxy uses `/info`.

**Attribution:** "Data by CoinGecko API" appears on the verdict card,
below the key numbers, in the trending list, and in the footer — wherever
data is shown.

### Smoke test findings (Demo API, no key — 3 Dec 2026)

Tested with `curl` from a VM (no key) against SOL, BONK, and the thin token
`ishoespeed`:

- Every core onchain endpoint (`token_price`, Token Data, `/info`,
  `top_holders`, `pools`, `new_pools`, pool list, `/onchain/search/pools`)
  returned **401** without a key. The Demo API **cannot** be used for an
  end-to-end prototype.
- The only one that worked without a key: **`trending_pools` (200)** — used
  for discovery + partial verdicts (liquidity + pool age + momentum).
- **wSOL anomaly:** onchain calls using only the wSOL address
  (`Sosha1...2`) returned HTTP 000 (empty reply), repeated across 4
  different endpoints. That is why the SOL price comes from `/simple/price`
  (verified 200), not from an onchain endpoint.

### Fixture / dev mode

Until the Analyst key arrives, the UI + scoring logic run on sample
payloads in `src/lib/fixtures.ts` (SOL, BONK, USDC) — shaped after the
CoinGecko response schema in the docs (WOJAK Token Info example), with
SOL/BONK prices from the `/simple/price` smoke test (SOL $67.02; BONK
$0.00000211, 3 Dec 2026). Fixtures are always clearly labelled in the UI
and **never** presented as live data. Once the proxy has a key, live data
always wins and fixtures are never used.

## How Solana is used

- **Solana onchain data** (`network=solana` on every CoinGecko onchain
  endpoint) is ApeCheck's Solana integration: pools, prices, holders, and
  token security are all read from the Solana network.
- **The token address** is a Solana mint address (base58, 32–44
  characters) — validated on the client (`src/lib/validate.ts`) and in
  the proxy.
- **wSOL special case:** Wrapped SOL's price comes from `/simple/price`,
  because onchain endpoints return an empty reply for the wSOL mint alone
  (smoke test finding above).
- **This pass:** no database, no LLM, no wallet connect. Wallet connect
  ("check a token in your wallet") is an optional extra if time remains —
  not a verdict requirement.

## Scoring formula (transparent)

Score 0–100, the sum of 5 factors. Verdict: **≥70 Safe, 40–69 Caution,
<40 Avoid.** Full logic: `src/lib/scoring.ts`.

| Factor | Weight | How it is scored (summary) |
|---|---|---|
| Liquidity | 25 | Largest pool ≥$1M → 25; ≥$250K → 20; ≥$50K → 14; ≥$10K → 8; >0 → 4; no data → 0 |
| Pool age | 15 | ≥180 days → 15; ≥90 → 13; ≥30 → 10; ≥7 → 6; ≥1 → 3; <1 day → 1; no data → 0 |
| Mint / freeze authority | 25 | Both revoked → 25; one revoked → 15; both live → 0; honeypot → 0 + forced Avoid verdict; no data → 0 |
| Holder concentration | 20 | Top-10 ≤10% of supply → 20; ≤20% → 16; ≤30% → 12; ≤40% → 8; ≤50% → 4; >50% → 0; no data → 0 |
| Sell pressure | 15 | Sell/(buy+sell) ratio 24h ≤50% → 15; ≤60% → 11; ≤70% → 7; ≤80% → 3; >80% → 0; if no transaction data, use the 24h price change |

### Conservative rules (defaults when data is thin)

- **If security data (mint/freeze authority) is unavailable → verdict
  capped at "Caution", never "Safe"** (score capped at 69). That factor
  is shown as **"data unavailable"**.
- If the data is only partial from trending pools (no security data at
  all) → same, capped at "Caution".
- If there is almost no data at all → "Caution".
- If the token is detected as a honeypot → always "Avoid", whatever the
  score.

The principle: better too cautious than labelling "Safe" a token with
incomplete data. A wrong verdict does more damage than a conservative one.

## Architecture

```
Browser ──► /api/check?mint=... ──► CoinGecko Pro API (key from env)
 (React + Vite + TS + Tailwind, no key in the client)
                 │
                 ├── 60-second in-memory cache per token
                 ├── rate limit 30 req/min per IP
                 └── clear 503 NO_API_KEY when the key is not set

Browser ──► /v/<mint>  (shareable verdict, live re-fetch, no login)
```

Key files:

- `api/check.ts` — serverless proxy (Vercel), the only place the key is read.
- `src/lib/scoring.ts` — scoring formula + verdict (pure, no LLM).
- `src/lib/fixtures.ts` — sample data for dev mode (clearly labelled in the UI).
- `src/lib/api.ts` — client: proxy first, fixture if the proxy has no key yet.
- `src/components/VerdictCard.tsx` — verdict card + per-factor reasons.
- `src/components/TokenChecker.tsx` — input + validation + example buttons.
- `src/pages/VerdictPage.tsx` — the `/v/:mint` page.

## Key security

- The key lives **only** in `process.env.COINGECKO_API_KEY` on the server
  (Vercel env / local `.env`). `.env` is git-ignored; the repo only
  contains `.env.example` (no real key).
- The frontend never calls CoinGecko directly — only `/api/check`.
- Pre-submit audit: `grep -r "CG-" --exclude-dir=node_modules .` must be
  empty; `grep -ri "coingecko_api_key\s*=" .` must be empty too.

## Status (honest)

- [x] **Real Analyst API key** — connected 4 Dec 2026; live smoke test passed.
- [x] **Live deploy** (Vercel) + `COINGECKO_API_KEY` set in production.
- [x] **Live verification of the `top_holders` and `pools` schemas** — smoke test 4 Dec 2026.
- [x] **Demo video ≤3 minutes** + 3 screenshots.
- [x] **5-token test** (SOL, BONK, USDC, JUP, BB84) + clean-tab verdict link test.
- [x] **Submitted on Superteam Earn** (Consumer Apps track) — 4 Dec 2026 ~11:02 WIB. Results 22 Dec 2026.
- [ ] (Optional) wallet connect — "check a token in your wallet".

## License

MIT — free to use, with "Data by CoinGecko API" attribution kept wherever
CoinGecko data is shown.
