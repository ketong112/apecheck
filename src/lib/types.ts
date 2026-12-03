/**
 * Shared types for ApeCheck.
 *
 * The JSON contract between the serverless proxy (api/check.ts) and the
 * frontend is TokenCheckData. The proxy builds it from CoinGecko API
 * responses; the frontend only ever consumes it (plus local fixtures).
 */

export type Verdict = 'Aman' | 'Hati-hati' | 'Hindari';

export type FactorId =
  | 'liquidity'
  | 'poolAge'
  | 'authority'
  | 'holders'
  | 'sellPressure';

export type FactorStatus = 'ok' | 'warn' | 'bad' | 'unknown';

export interface FactorResult {
  id: FactorId;
  label: string;
  /** Points earned, 0..weight. */
  score: number;
  weight: number;
  status: FactorStatus;
  /** Plain-language explanation, always with numbers when available. */
  explanation: string;
  sourceUrl: string;
  sourceLabel: string;
}

export interface TokenCheckData {
  mint: string;
  name: string | null;
  symbol: string | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  /** USD reserve of the largest pool (top pool by liquidity). */
  liquidityUsd: number | null;
  poolCreatedAt: string | null;
  poolAddress: string | null;
  volume24hUsd: number | null;
  priceChange24hPct: number | null;
  buys24h: number | null;
  sells24h: number | null;
  /**
   * From CoinGecko Token Info (/info): "no" = revoked, an address string =
   * still alive, null = not returned / unknown.
   */
  mintAuthority: string | 'no' | null;
  freezeAuthority: string | 'no' | null;
  isHoneypot: boolean | 'unknown' | null;
  /** GeckoTerminal trust score 0-100, null when unavailable. */
  gtScore: number | null;
  /** % of total supply held by the top 10 holders (Solana). */
  top10HoldersPct: number | null;
  developerHoldingPct: number | null;
  holdersCount: number | null;
  /** 'live' = CoinGecko API via proxy, 'fixture' = bundled example data,
   *  'trending-partial' = only trending-pool fields (no security data). */
  source: 'live' | 'fixture' | 'trending-partial';
  fetchedAt: string;
  warnings: string[];
}

export interface ScoreResult {
  score: number;
  verdict: Verdict;
  factors: FactorResult[];
  /** True when a conservative cap was applied (never "Aman" on thin data). */
  capped: boolean;
  capReason: string | null;
}

export interface CheckError {
  code: string;
  message: string;
  hint?: string;
}

export type CheckResult =
  | { kind: 'live' | 'fixture'; data: TokenCheckData }
  | { kind: 'error'; error: CheckError };

export interface TrendingPool {
  mint: string;
  name: string;
  poolAddress: string;
  liquidityUsd: number | null;
  fdvUsd: number | null;
  poolCreatedAt: string | null;
  priceChange24hPct: number | null;
  buys24h: number | null;
  sells24h: number | null;
  volume24hUsd: number | null;
}
