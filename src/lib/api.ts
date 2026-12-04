/**
 * Frontend data client.
 *
 * The browser NEVER talks to CoinGecko directly with a key and NEVER holds
 * the API key. It only calls our own serverless proxy (/api/check). The
 * proxy holds the key server-side.
 *
 * Fallback chain for a token check:
 *   1. /api/check?mint=... (Vercel serverless proxy, key from env)
 *   2. Bundled fixture, if one exists for that mint — clearly labelled
 *      "sample data" in the UI. Only used when the proxy says the key is
 *      not configured yet (or is unreachable in local dev).
 *   3. A clear error state (never a crash, never a fake verdict).
 *
 * Trending pools work WITHOUT a key (smoke test: 200 on the Demo API),
 * so discovery stays live even before the Analyst key arrives.
 */

import { getFixture } from './fixtures';
import type {
  CheckError,
  CheckResult,
  TokenCheckData,
  TrendingPool,
} from './types';

const PROXY_BASE = '/api/check';
const DEMO_API = 'https://api.coingecko.com/api/v3';

interface ProxyCheckBody {
  ok: boolean;
  data?: TokenCheckData;
  error?: CheckError;
  cached?: boolean;
}

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? (JSON.parse(text) as unknown) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const err = (body as ProxyCheckBody | null)?.error;
    throw new Error(
      err?.message ?? `Request failed (HTTP ${res.status}).`,
    );
  }
  return body;
}

export async function fetchCheck(mint: string): Promise<CheckResult> {
  try {
    const body = (await fetchJson(
      `${PROXY_BASE}?mint=${encodeURIComponent(mint)}`,
    )) as ProxyCheckBody;
    if (body.ok && body.data) {
      return { kind: 'live', data: body.data };
    }
    const code = body.error?.code ?? 'PROXY_ERROR';
    if (code === 'NO_API_KEY' || code === 'PROXY_UNAVAILABLE') {
      const fixture = getFixture(mint);
      if (fixture) return { kind: 'fixture', data: fixture };
    }
    return {
      kind: 'error',
      error: body.error ?? {
        code,
        message: 'The proxy returned an error with no explanation.',
      },
    };
  } catch (e) {
    // Proxy unreachable (e.g. `vite dev` without the Vercel function) or
    // network error — fall back to fixture for known example tokens.
    const fixture = getFixture(mint);
    if (fixture) return { kind: 'fixture', data: fixture };
    return {
      kind: 'error',
      error: {
        code: 'PROXY_UNAVAILABLE',
        message:
          e instanceof Error
            ? e.message
            : 'Could not reach the ApeCheck server.',
        hint: 'Try again in a moment. If the problem persists, the CoinGecko API key may not be installed on the server yet.',
      },
    };
  }
}

interface TrendingApiPool {
  attributes?: {
    address?: string;
    name?: string;
    reserve_in_usd?: string;
    fdv_usd?: string;
    pool_created_at?: string;
    price_change_percentage?: { h24?: string };
    volume_usd?: { h24?: string };
    transactions?: { h24?: { buys?: number; sells?: number } };
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
  };
}

function parseTrending(body: unknown): TrendingPool[] {
  const data = (body as { data?: TrendingApiPool[] } | null)?.data;
  if (!Array.isArray(data)) return [];
  const out: TrendingPool[] = [];
  for (const p of data) {
    const id = p.relationships?.base_token?.data?.id ?? '';
    // Relationship id looks like "solana_<mint>".
    const mint = id.startsWith('solana_') ? id.slice('solana_'.length) : '';
    if (!mint) continue;
    const a = p.attributes ?? {};
    out.push({
      mint,
      name: a.name ?? mint.slice(0, 8),
      poolAddress: a.address ?? '',
      liquidityUsd: a.reserve_in_usd ? Number(a.reserve_in_usd) : null,
      fdvUsd: a.fdv_usd ? Number(a.fdv_usd) : null,
      poolCreatedAt: a.pool_created_at ?? null,
      priceChange24hPct: a.price_change_percentage?.h24
        ? Number(a.price_change_percentage.h24)
        : null,
      buys24h: a.transactions?.h24?.buys ?? null,
      sells24h: a.transactions?.h24?.sells ?? null,
      volume24hUsd: a.volume_usd?.h24 ? Number(a.volume_usd.h24) : null,
    });
  }
  return out;
}

export async function fetchTrending(): Promise<{
  pools: TrendingPool[];
  error: string | null;
}> {
  // 1. Our proxy (works with or without a key — trending is a Demo endpoint).
  try {
    const body = await fetchJson(`${PROXY_BASE}?trending=1`);
    const pools = parseTrending(
      (body as { data?: unknown } | null)?.data ?? body,
    );
    if (pools.length > 0) return { pools, error: null };
  } catch {
    // fall through to direct Demo API
  }
  // 2. Direct Demo API (no key needed for trending_pools, per smoke test).
  try {
    const res = await fetch(
      `${DEMO_API}/onchain/networks/solana/trending_pools`,
      { headers: { Accept: 'application/json' } },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body: unknown = await res.json();
    return { pools: parseTrending(body), error: null };
  } catch {
    return {
      pools: [],
      error: 'The trending list could not be loaded right now.',
    };
  }
}
