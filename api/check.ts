/**
 * ApeCheck proxy — Vercel serverless function (Node runtime).
 *
 * One function, two modes:
 *   GET /api/check?mint=<solana mint>
 *     Full token check. Needs COINGECKO_API_KEY (Analyst plan, Pro API).
 *     Without the key it answers 503 NO_API_KEY with a clear message —
 *     never a crash, never a fake verdict. The frontend then falls back
 *     to bundled fixtures for known example tokens.
 *   GET /api/check?trending=1
 *     Trending Solana pools. Works WITHOUT a key (Demo API) — the smoke
 *     test on 3 Dec 2026 proved trending_pools returns 200 without a key,
 *     while every other core onchain endpoint returns 401.
 *
 * The API key lives ONLY here, server-side, read from env. It is never
 * sent to the browser, never logged, never committed.
 *
 * CoinGecko endpoints used (all network=solana):
 *   - /onchain/networks/solana/tokens/{mint}/info   <- SECURITY fields.
 *     mint_authority / freeze_authority ("no" = revoked, address = alive),
 *     is_honeypot, gt_score, holders.distribution_percentage (top_10 etc.),
 *     developer_holding_percentage.
 *     CORRECTION (smoke test 3 Dec 2026): these fields are NOT on
 *     /tokens/{mint} ("Token Data" — price/supply/volume only). They live
 *     on the /info variant. Calling the wrong one silently loses the most
 *     important verdict factor.
 *   - /onchain/networks/solana/tokens/{mint}        <- Token Data (price, FDV, market cap)
 *   - /onchain/networks/solana/tokens/{mint}/pools  <- top pool: liquidity, age, volume, tx
 *   - /onchain/networks/solana/tokens/{mint}/top_holders
 *   - /simple/price?ids=solana                      <- wSOL price ONLY.
 *     ANOMALY (smoke test): every onchain call using ONLY the wSOL mint
 *     (Sosha1...2) returns an empty reply (HTTP 000). SOL price therefore
 *     comes from /simple/price, which returns 200 without a key.
 *
 * Behaviour: 60s in-memory cache per mint, simple per-IP rate limit
 * (30 req/min), 10s upstream timeout, partial failure tolerated —
 * if /info fails but price data works, security fields come back null and
 * the frontend caps the verdict at "Caution" instead of failing.
 */

// Minimal structural types for the Vercel Node req/res objects, so this
// file needs no @vercel/node dependency.
interface VercelReq {
  method?: string;
  query: Record<string, string | string[] | undefined>;
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

interface VercelRes {
  status(code: number): VercelRes;
  json(body: unknown): void;
  setHeader(name: string, value: string): void;
}

const PRO_API = 'https://pro-api.coingecko.com/api/v3';
const DEMO_API = 'https://api.coingecko.com/api/v3';
const WSOL_MINT = 'Sosha1:<sha_signature>2';
const CACHE_TTL_MS = 60_000;
const RATE_LIMIT_PER_MIN = 30;
const UPSTREAM_TIMEOUT_MS = 10_000;

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const rateLimits = new Map<string, { count: number; resetAt: number }>();

function clientIp(req: VercelReq): string {
  const forwarded = req.headers['x-forwarded-for'];
  const first = Array.isArray(forwarded)
    ? forwarded[0]
    : (forwarded ?? '').split(',')[0].trim();
  return first || req.socket?.remoteAddress || 'unknown';
}

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimits.get(ip);
  if (!entry || now >= entry.resetAt) {
    rateLimits.set(ip, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_LIMIT_PER_MIN;
}

function getCached(key: string): unknown | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

function setCached(key: string, data: unknown): void {
  cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

function fail(
  res: VercelRes,
  status: number,
  code: string,
  message: string,
  hint?: string,
): void {
  res.status(status).json({ ok: false, error: { code, message, hint } });
}

async function fetchJson(
  url: string,
  apiKey: string | null,
): Promise<{ status: number; body: unknown }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey) headers['x-cg-pro-api-key'] = apiKey;
    const res = await fetch(url, { headers, signal: ctrl.signal });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return { status: res.status, body };
  } finally {
    clearTimeout(timer);
  }
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null;
}

type Attrs = Record<string, unknown>;

function attrsOf(body: unknown): Attrs {
  const data = (body as { data?: unknown } | null)?.data;
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const a = (data as { attributes?: unknown }).attributes;
    if (a && typeof a === 'object') return a as Attrs;
  }
  return {};
}

/** Parse the /info security payload into TokenCheckData security fields. */
function parseInfo(a: Attrs): {
  mintAuthority: string | 'no' | null;
  freezeAuthority: string | 'no' | null;
  isHoneypot: boolean | 'unknown' | null;
  gtScore: number | null;
  top10HoldersPct: number | null;
  developerHoldingPct: number | null;
  holdersCount: number | null;
  name: string | null;
  symbol: string | null;
} {
  const holders =
    a.holders && typeof a.holders === 'object'
      ? (a.holders as Attrs)
      : null;
  const dist =
    holders?.distribution_percentage &&
    typeof holders.distribution_percentage === 'object'
      ? (holders.distribution_percentage as Attrs)
      : null;
  const honeypot = a.is_honeypot;
  return {
    // "no" = revoked, an address string = still alive, null = not returned.
    mintAuthority:
      a.mint_authority === 'no'
        ? 'no'
        : (str(a.mint_authority) ?? null),
    freezeAuthority:
      a.freeze_authority === 'no'
        ? 'no'
        : (str(a.freeze_authority) ?? null),
    isHoneypot:
      typeof honeypot === 'boolean'
        ? honeypot
        : honeypot === 'unknown'
          ? 'unknown'
          : null,
    gtScore: num(a.gt_score),
    top10HoldersPct: dist ? num(dist.top_10) : null,
    developerHoldingPct: num(a.developer_holding_percentage),
    holdersCount: holders ? num(holders.count) : null,
    name: str(a.name),
    symbol: str(a.symbol),
  };
}

interface PoolRow {
  address: string | null;
  liquidityUsd: number | null;
  createdAt: string | null;
  volume24hUsd: number | null;
  priceChange24hPct: number | null;
  buys24h: number | null;
  sells24h: number | null;
}

function parsePoolRow(p: unknown): PoolRow | null {
  if (!p || typeof p !== 'object') return null;
  const a = (p as { attributes?: Attrs }).attributes ?? {};
  const vol =
    a.volume_usd && typeof a.volume_usd === 'object'
      ? (a.volume_usd as Attrs)
      : null;
  const chg =
    a.price_change_percentage &&
    typeof a.price_change_percentage === 'object'
      ? (a.price_change_percentage as Attrs)
      : null;
  const tx =
    a.transactions && typeof a.transactions === 'object'
      ? (a.transactions as Attrs)
      : null;
  const h24 =
    tx?.h24 && typeof tx.h24 === 'object' ? (tx.h24 as Attrs) : null;
  return {
    address: str(a.address),
    liquidityUsd: num(a.reserve_in_usd),
    createdAt: str(a.pool_created_at),
    volume24hUsd: vol ? num(vol.h24) : null,
    priceChange24hPct: chg ? num(chg.h24) : null,
    buys24h: h24 ? num(h24.buys) : null,
    sells24h: h24 ? num(h24.sells) : null,
  };
}

/** Top pool = highest reserve_in_usd. */
function pickTopPool(body: unknown): PoolRow | null {
  const data = (body as { data?: unknown[] } | null)?.data;
  if (!Array.isArray(data)) return null;
  let best: PoolRow | null = null;
  for (const row of data) {
    const parsed = parsePoolRow(row);
    if (!parsed) continue;
    if (!best || (parsed.liquidityUsd ?? 0) > (best.liquidityUsd ?? 0)) {
      best = parsed;
    }
  }
  return best;
}

async function handleTrending(
  req: VercelReq,
  res: VercelRes,
  apiKey: string | null,
): Promise<void> {
  const cacheKey = 'trending';
  const cached = getCached(cacheKey);
  if (cached) {
    res.status(200).json({ ok: true, cached: true, data: cached });
    return;
  }
  // trending_pools works on the Demo API without a key (smoke test: 200).
  // With a key we still use the Demo host — no need to spend Pro quota.
  const { status, body } = await fetchJson(
    `${DEMO_API}/onchain/networks/solana/trending_pools`,
    null,
  ).catch(() => ({ status: 502, body: null }));
  void apiKey;
  void req;
  if (status !== 200 || !body) {
    fail(
      res,
      502,
      'UPSTREAM_ERROR',
      'CoinGecko trending_pools cannot be reached right now.',
      'Try again in a moment.',
    );
    return;
  }
  setCached(cacheKey, body);
  res.status(200).json({ ok: true, cached: false, data: body });
}

async function handleCheck(
  req: VercelReq,
  res: VercelRes,
  apiKey: string,
  mint: string,
): Promise<void> {
  const cacheKey = `check:${mint}`;
  const cached = getCached(cacheKey);
  if (cached) {
    res.status(200).json({ ok: true, cached: true, data: cached });
    return;
  }

  const warnings: string[] = [];
  const isWsol = mint === WSOL_MINT;

  // wSOL: onchain calls with only the wSOL mint return an empty reply
  // (HTTP 000, smoke test 3 Dec 2026). Price comes from /simple/price.
  // /info is still attempted once — it may work with a real key.
  const calls: Promise<{ status: number; body: unknown }>[] = [];
  const callNames: string[] = [];
  const enc = encodeURIComponent(mint);

  if (!isWsol) {
    calls.push(fetchJson(`${PRO_API}/onchain/networks/solana/tokens/${enc}`, apiKey));
    callNames.push('token');
    calls.push(fetchJson(`${PRO_API}/onchain/networks/solana/tokens/${enc}/pools`, apiKey));
    callNames.push('pools');
    calls.push(fetchJson(`${PRO_API}/onchain/networks/solana/tokens/${enc}/top_holders`, apiKey));
    callNames.push('top_holders');
  }
  calls.push(fetchJson(`${PRO_API}/onchain/networks/solana/tokens/${enc}/info`, apiKey));
  callNames.push('info');
  if (isWsol) {
    calls.push(
      fetchJson(`${DEMO_API}/simple/price?ids=solana&vs_currencies=usd`, null),
    );
    callNames.push('simple_price');
  }

  const settled = await Promise.allSettled(calls);
  const byName = new Map<string, { status: number; body: unknown }>();
  settled.forEach((s, i) => {
    if (s.status === 'fulfilled') {
      byName.set(callNames[i], s.value);
    } else {
      warnings.push(
        `Endpoint ${callNames[i]} could not be reached (${s.reason instanceof Error ? s.reason.message : 'network error'}).`,
      );
    }
  });

  // Auth / not-found handling on the calls that did answer.
  for (const [name, r] of byName) {
    if (r.status === 401 || r.status === 403) {
      fail(
        res,
        502,
        'UPSTREAM_UNAUTHORIZED',
        'The CoinGecko API key was rejected by the server (401/403).',
        'Check COINGECKO_API_KEY in the server environment — the key may be wrong, expired, or not a Pro plan.',
      );
      return;
    }
    if (r.status === 429) {
      fail(
        res,
        502,
        'UPSTREAM_RATE_LIMITED',
        'CoinGecko is rate-limiting requests (429). Try again in a moment.',
      );
      return;
    }
    if (name === 'token' && r.status === 404) {
      fail(
        res,
        404,
        'TOKEN_NOT_FOUND',
        'Token not found on CoinGecko for the Solana network.',
        'Double-check the address — it may be pasted wrong, or the token may not be indexed yet.',
      );
      return;
    }
  }

  const info = byName.get('info');
  const token = byName.get('token');
  const pools = byName.get('pools');
  const topHolders = byName.get('top_holders');
  const simplePrice = byName.get('simple_price');

  if (!info && !token && !pools) {
    fail(
      res,
      502,
      'UPSTREAM_ERROR',
      'All CoinGecko endpoints failed to respond for this token.',
      'Try again in a moment. If it continues, check the CoinGecko API status.',
    );
    return;
  }

  const sec = info && info.status === 200 ? parseInfo(attrsOf(info.body)) : null;
  if (info && info.status !== 200) {
    warnings.push(
      `Token Info (/info) returned HTTP ${info.status} — security data (mint/freeze authority, holder distribution) unavailable, verdict capped at "Caution".`,
    );
  } else if (!info) {
    warnings.push(
      'Token Info (/info) could not be reached — security data (mint/freeze authority, holder distribution) unavailable, verdict capped at "Caution".',
    );
  }

  const tokenAttrs = token && token.status === 200 ? attrsOf(token.body) : {};
  const topPool = pools && pools.status === 200 ? pickTopPool(pools.body) : null;

  // top_holders schema is not yet verified live (401 before key). Parse
  // tolerantly: sum the top-10 percentages when the fields exist.
  let top10FromHolders: number | null = null;
  if (topHolders && topHolders.status === 200) {
    const rows = (topHolders.body as { data?: unknown[] } | null)?.data;
    if (Array.isArray(rows)) {
      let sum = 0;
      let counted = 0;
      for (const row of rows.slice(0, 10)) {
        const a =
          row && typeof row === 'object'
            ? ((row as { attributes?: Attrs }).attributes ?? {})
            : {};
        const pct =
          num(a.percentage) ??
          num(a.percentage_of_total_supply) ??
          num(a.share);
        if (pct !== null) {
          sum += pct;
          counted += 1;
        }
      }
      if (counted > 0) top10FromHolders = sum;
    }
  }

  let priceUsd: number | null = num(tokenAttrs.price_usd);
  if (isWsol && simplePrice && simplePrice.status === 200) {
    const sol = (simplePrice.body as { solana?: { usd?: unknown } } | null)?.solana;
    priceUsd = num(sol?.usd) ?? priceUsd;
  }

  const data = {
    mint,
    name: sec?.name ?? str(tokenAttrs.name),
    symbol: sec?.symbol ?? str(tokenAttrs.symbol),
    priceUsd,
    fdvUsd: num(tokenAttrs.fdv_usd),
    marketCapUsd: num(tokenAttrs.market_cap_usd),
    liquidityUsd: topPool?.liquidityUsd ?? num(tokenAttrs.total_reserve_in_usd),
    poolCreatedAt: topPool?.createdAt ?? null,
    poolAddress: topPool?.address ?? null,
    volume24hUsd: topPool?.volume24hUsd ?? null,
    priceChange24hPct: topPool?.priceChange24hPct ?? null,
    buys24h: topPool?.buys24h ?? null,
    sells24h: topPool?.sells24h ?? null,
    mintAuthority: sec?.mintAuthority ?? null,
    freezeAuthority: sec?.freezeAuthority ?? null,
    isHoneypot: sec?.isHoneypot ?? null,
    gtScore: sec?.gtScore ?? null,
    top10HoldersPct: sec?.top10HoldersPct ?? top10FromHolders,
    developerHoldingPct: sec?.developerHoldingPct ?? null,
    holdersCount: sec?.holdersCount ?? null,
    source: 'live',
    fetchedAt: new Date().toISOString(),
    warnings,
  };

  setCached(cacheKey, data);
  res.status(200).json({ ok: true, cached: false, data });
}

export default async function handler(req: VercelReq, res: VercelRes): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');

  if (req.method !== 'GET') {
    fail(res, 405, 'METHOD_NOT_ALLOWED', 'Only GET is supported.');
    return;
  }

  if (rateLimited(clientIp(req))) {
    fail(
      res,
      429,
      'RATE_LIMITED',
      'Too many requests from this IP. Wait a moment and try again.',
      'Limit: 30 requests per minute per IP.',
    );
    return;
  }

  const apiKey = process.env.COINGECKO_API_KEY?.trim() || null;

  const trending = req.query.trending;
  if (trending === '1' || trending === 'true') {
    await handleTrending(req, res, apiKey);
    return;
  }

  const rawMint = req.query.mint;
  const mint = Array.isArray(rawMint) ? rawMint[0] : rawMint;
  if (!mint) {
    fail(
      res,
      400,
      'MISSING_MINT',
      'The ?mint= parameter is required, with a Solana token address.',
    );
    return;
  }
  if (!BASE58_RE.test(mint.trim())) {
    fail(
      res,
      400,
      'INVALID_MINT',
      'Invalid Solana token address (base58, 32–44 characters).',
    );
    return;
  }

  // Graceful degradation: the Analyst key is not here yet (form deadline
  // 13 Dec 2026 06:59 WIB). Answer clearly instead of crashing — the
  // frontend falls back to fixtures for example tokens.
  if (!apiKey) {
    fail(
      res,
      503,
      'NO_API_KEY',
      'The CoinGecko API key is not installed on the server (COINGECKO_API_KEY is empty).',
      'CoinGecko onchain endpoints need an Analyst (Pro) key. Fill in the API access form before 13 Dec 2026 06:59 WIB, then set COINGECKO_API_KEY in the Vercel environment. Meanwhile, the example tokens (SOL, BONK, USDC) use sample data.',
    );
    return;
  }

  await handleCheck(req, res, apiKey, mint.trim());
}
