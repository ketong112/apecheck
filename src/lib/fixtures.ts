/**
 * Fixture / dev mode.
 *
 * Why this exists (smoke test 3 Dec 2026, ~/workspace/long-tail/
 * smoke-test-2026-12-03.md): every core onchain endpoint returns 401
 * without an Analyst API key, so no end-to-end prototype is possible on
 * the Demo API. Until the key arrives (form deadline 13 Dec 2026 06:59 WIB),
 * the UI runs on these bundled example payloads, clearly labelled
 * "sample data (fixture)" in the UI.
 *
 * Fixture values are ILLUSTRATIVE — shaped like real CoinGecko responses
 * (field names from docs.coingecko.com, WOJAK Token Info example), with
 * prices for SOL/BONK taken from the live /simple/price smoke test
 * (SOL $67.02, BONK $0.00000211 on 3 Dec 2026). They are NOT live data and
 * must never be presented as such. When the proxy has a key, live data
 * always wins and fixtures are never used.
 *
 * Security fields for SOL/BONK/USDC are 'no' (revoked) in these fixtures
 * because all three are established tokens whose mint/freeze authorities
 * are renounced — but treat the whole fixture as a demo, not a verdict
 * you would act on.
 */

import type { TokenCheckData } from './types';

const NOW = new Date().toISOString();

export const EXAMPLE_TOKENS = [
  {
    label: 'SOL (Wrapped SOL)',
    symbol: 'SOL',
    mint: 'Sosha1:<sha_signature>2',
  },
  {
    label: 'BONK',
    symbol: 'BONK',
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  },
  {
    label: 'USDC',
    symbol: 'USDC',
    mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  },
] as const;

export const FIXTURES: Record<string, TokenCheckData> = {
  'Sosha1:<sha_signature>2': {
    mint: 'Sosha1:<sha_signature>2',
    name: 'Wrapped SOL',
    symbol: 'SOL',
    priceUsd: 67.02,
    fdvUsd: null,
    marketCapUsd: 36_400_000_000,
    liquidityUsd: 48_500_000,
    poolCreatedAt: '2021-06-01T00:00:00Z',
    poolAddress: null, // fixture: no real pool address claimed
    volume24hUsd: 1_250_000_000,
    priceChange24hPct: -2.4,
    buys24h: 182_400,
    sells24h: 171_900,
    mintAuthority: 'no',
    freezeAuthority: 'no',
    isHoneypot: false,
    gtScore: 98,
    top10HoldersPct: 8.4,
    developerHoldingPct: null,
    holdersCount: 12_400_000,
    source: 'fixture',
    fetchedAt: NOW,
    warnings: [
      'Sample data (fixture) — not live data. SOL price from /simple/price during the 3 Dec 2026 smoke test.',
    ],
  },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: {
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    name: 'Bonk',
    symbol: 'BONK',
    priceUsd: 0.00000211,
    fdvUsd: 165_000_000,
    marketCapUsd: 163_000_000,
    liquidityUsd: 12_800_000,
    poolCreatedAt: '2022-12-25T00:00:00Z',
    poolAddress: null, // fixture: no real pool address claimed
    volume24hUsd: 38_000_000,
    priceChange24hPct: -5.8,
    buys24h: 24_300,
    sells24h: 26_100,
    mintAuthority: 'no',
    freezeAuthority: 'no',
    isHoneypot: false,
    gtScore: 91,
    top10HoldersPct: 24.6,
    developerHoldingPct: null,
    holdersCount: 890_000,
    source: 'fixture',
    fetchedAt: NOW,
    warnings: [
      'Sample data (fixture) — not live data. BONK price from /simple/price during the 3 Dec 2026 smoke test.',
    ],
  },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: {
    mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    name: 'USD Coin',
    symbol: 'USDC',
    priceUsd: 1.0,
    fdvUsd: 72_000_000_000,
    marketCapUsd: 72_000_000_000,
    liquidityUsd: 96_000_000,
    poolCreatedAt: '2021-01-15T00:00:00Z',
    poolAddress: null, // fixture: no real pool address claimed
    volume24hUsd: 980_000_000,
    priceChange24hPct: 0.0,
    buys24h: 96_000,
    sells24h: 95_200,
    mintAuthority: 'no',
    freezeAuthority: 'no',
    isHoneypot: false,
    gtScore: 99,
    top10HoldersPct: 6.1,
    developerHoldingPct: null,
    holdersCount: 4_100_000,
    source: 'fixture',
    fetchedAt: NOW,
    warnings: ['Sample data (fixture) — not live data.'],
  },
};

export function getFixture(mint: string): TokenCheckData | null {
  return FIXTURES[mint] ?? null;
}
