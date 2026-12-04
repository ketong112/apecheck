/**
 * ApeCheck scoring — transparent, conservative, no LLM.
 *
 * Weights (total 100):
 *   liquidity    25 — how deep the biggest pool is
 *   poolAge      15 — how long the biggest pool has existed
 *   authority    25 — mint/freeze authority revoked? honeypot?
 *   holders      20 — top-10 holder concentration
 *   sellPressure 15 — buys vs sells + 24h price move
 *
 * Verdict thresholds: >= 70 Safe, 40–69 Caution, < 40 Avoid.
 *
 * Conservative defaults (never "Safe" on thin data):
 * - If mint/freeze authority data is missing -> verdict capped at
 *   "Caution" (score capped at 69), factor shown as "data unavailable".
 * - If the token is flagged a honeypot -> "Avoid", always.
 * - If the data comes from trending pools only (no security data at all)
 *   -> verdict capped at "Caution".
 * - If almost nothing is known (no liquidity, no holders, no authority)
 *   -> "Caution", never "Safe".
 */

import type {
  FactorResult,
  ScoreResult,
  TokenCheckData,
  Verdict,
} from './types';

export const WEIGHTS = {
  liquidity: 25,
  poolAge: 15,
  authority: 25,
  holders: 20,
  sellPressure: 15,
} as const;

export function fmtUsd(n: number | null): string {
  if (n === null || Number.isNaN(n)) return 'unknown';
  if (n >= 1_000_000) return `US$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `US$${(n / 1_000).toFixed(1)}K`;
  if (n >= 1) return `US$${n.toFixed(2)}`;
  return `US$${n.toFixed(6)}`;
}

export function fmtPrice(n: number | null): string {
  if (n === null || Number.isNaN(n)) return 'unknown';
  if (n >= 1) return `US$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  return `US$${n.toFixed(8)}`;
}

export function fmtAge(iso: string | null, nowMs = Date.now()): string {
  if (!iso) return 'unknown';
  const ms = nowMs - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 0) return 'unknown';
  const days = ms / 86_400_000;
  if (days >= 365) return `${(days / 365).toFixed(1)} years`;
  if (days >= 30) return `${Math.floor(days)} days`;
  if (days >= 1) return `${days.toFixed(1)} days`;
  const hours = ms / 3_600_000;
  if (hours >= 1) return `${hours.toFixed(1)} hours`;
  return `${Math.max(1, Math.round(ms / 60_000))} min`;
}

function ageDays(iso: string | null, nowMs = Date.now()): number | null {
  if (!iso) return null;
  const ms = nowMs - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 0) return null;
  return ms / 86_400_000;
}

function geckoTerminalTokenUrl(mint: string): string {
  return `https://www.geckoterminal.com/solana/tokens/${mint}`;
}

function geckoTerminalPoolUrl(poolAddress: string | null, mint: string): string {
  if (poolAddress) return `https://www.geckoterminal.com/solana/pools/${poolAddress}`;
  return geckoTerminalTokenUrl(mint);
}

export function scoreToken(d: TokenCheckData): ScoreResult {
  const factors: FactorResult[] = [];
  const tokenUrl = geckoTerminalTokenUrl(d.mint);
  const poolUrl = geckoTerminalPoolUrl(d.poolAddress, d.mint);

  // --- 1. Liquidity (25) ---
  let liqScore = 0;
  let liqStatus: FactorResult['status'] = 'unknown';
  let liqText: string;
  if (d.liquidityUsd === null) {
    liqText = 'Pool liquidity is unknown from CoinGecko data — impossible to judge how easily this token can be sold without the price crashing.';
  } else if (d.liquidityUsd >= 1_000_000) {
    liqScore = 25; liqStatus = 'ok';
    liqText = `Largest pool liquidity is ${fmtUsd(d.liquidityUsd)} — deep enough that small orders usually don't move the price much.`;
  } else if (d.liquidityUsd >= 250_000) {
    liqScore = 20; liqStatus = 'ok';
    liqText = `Largest pool liquidity is ${fmtUsd(d.liquidityUsd)} — decent, but large orders can still move the price.`;
  } else if (d.liquidityUsd >= 50_000) {
    liqScore = 14; liqStatus = 'warn';
    liqText = `Largest pool liquidity is only ${fmtUsd(d.liquidityUsd)} — thin. Selling even a moderate amount can crash the price.`;
  } else if (d.liquidityUsd >= 10_000) {
    liqScore = 8; liqStatus = 'warn';
    liqText = `Largest pool liquidity is only ${fmtUsd(d.liquidityUsd)} — very thin, the price is easy to push around.`;
  } else {
    liqScore = 4; liqStatus = 'bad';
    liqText = `Largest pool liquidity is only ${fmtUsd(d.liquidityUsd)} — practically no market at all; exiting a position could be very hard.`;
  }
  factors.push({
    id: 'liquidity', label: 'Liquidity', score: liqScore,
    weight: WEIGHTS.liquidity, status: liqStatus, explanation: liqText,
    sourceUrl: poolUrl, sourceLabel: 'GeckoTerminal — pool',
  });

  // --- 2. Pool age (15) ---
  const days = ageDays(d.poolCreatedAt);
  let ageScore = 0;
  let ageStatus: FactorResult['status'] = 'unknown';
  let ageText: string;
  if (days === null) {
    ageText = 'Pool age is unknown — impossible to judge whether this token has stood the test of time or was born yesterday.';
  } else if (days >= 180) {
    ageScore = 15; ageStatus = 'ok';
    ageText = `Pool has been live for ${fmtAge(d.poolCreatedAt)} — it has survived many market conditions.`;
  } else if (days >= 90) {
    ageScore = 13; ageStatus = 'ok';
    ageText = `Pool has been live for ${fmtAge(d.poolCreatedAt)} — long enough for a crypto token.`;
  } else if (days >= 30) {
    ageScore = 10; ageStatus = 'ok';
    ageText = `Pool is ${fmtAge(d.poolCreatedAt)} old — still young, but past its first month.`;
  } else if (days >= 7) {
    ageScore = 6; ageStatus = 'warn';
    ageText = `Pool is only ${fmtAge(d.poolCreatedAt)} old — still very young, with no proven track record.`;
  } else if (days >= 1) {
    ageScore = 3; ageStatus = 'warn';
    ageText = `Pool is only ${fmtAge(d.poolCreatedAt)} old — tokens this new are the most rug-pull-prone.`;
  } else {
    ageScore = 1; ageStatus = 'bad';
    ageText = `Pool is only ${fmtAge(d.poolCreatedAt)} old — a token born hours ago carries the highest risk.`;
  }
  factors.push({
    id: 'poolAge', label: 'Pool age', score: ageScore,
    weight: WEIGHTS.poolAge, status: ageStatus, explanation: ageText,
    sourceUrl: poolUrl, sourceLabel: 'GeckoTerminal — pool',
  });

  // --- 3. Mint / freeze authority + honeypot (25) ---
  let authScore = 0;
  let authStatus: FactorResult['status'] = 'unknown';
  let authText: string;
  const mintRevoked = d.mintAuthority === 'no';
  const freezeRevoked = d.freezeAuthority === 'no';
  if (d.isHoneypot === true) {
    authScore = 0; authStatus = 'bad';
    authText = 'CoinGecko flags this token as a honeypot — you likely cannot sell it again after buying. Do not buy.';
  } else if (d.mintAuthority === null && d.freezeAuthority === null) {
    authText = 'Data unavailable — CoinGecko did not return mint/freeze authority status for this token, so this security factor cannot be assessed. Verdict capped at "Caution".';
  } else if (mintRevoked && freezeRevoked) {
    authScore = 25; authStatus = 'ok';
    authText = 'Mint authority and freeze authority are both revoked — the creator cannot mint new tokens at will or freeze tokens in your wallet.';
  } else if (mintRevoked || freezeRevoked) {
    authScore = 15; authStatus = 'warn';
    authText = mintRevoked
      ? 'Mint authority is revoked, but freeze authority is still live — the creator can still freeze tokens in your wallet.'
      : 'Freeze authority is revoked, but mint authority is still live — the creator can still mint new tokens and dilute your holdings.';
  } else {
    authScore = 0; authStatus = 'bad';
    authText = 'Mint authority AND freeze authority are both still live — the creator can mint new tokens at any time and freeze tokens in your wallet. This is a big red flag.';
  }
  const gtNote = d.gtScore !== null ? ` GeckoTerminal trust score: ${d.gtScore}/100.` : '';
  if (authText && d.gtScore !== null && d.isHoneypot !== true) {
    authText += gtNote;
  }
  factors.push({
    id: 'authority', label: 'Mint / freeze authority', score: authScore,
    weight: WEIGHTS.authority, status: authStatus, explanation: authText,
    sourceUrl: tokenUrl, sourceLabel: 'CoinGecko Token Info (/info)',
  });

  // --- 4. Holder concentration (20) ---
  let holdScore = 0;
  let holdStatus: FactorResult['status'] = 'unknown';
  let holdText: string;
  if (d.top10HoldersPct === null) {
    holdText = 'Data unavailable — CoinGecko did not return holder distribution for this token, so ownership concentration cannot be assessed.';
  } else if (d.top10HoldersPct <= 10) {
    holdScore = 20; holdStatus = 'ok';
    holdText = `The top 10 holders own only ${d.top10HoldersPct.toFixed(2)}% of supply — ownership is spread out, so no single holder can crash the price alone.`;
  } else if (d.top10HoldersPct <= 20) {
    holdScore = 16; holdStatus = 'ok';
    holdText = `The top 10 holders own ${d.top10HoldersPct.toFixed(2)}% of supply — still fairly spread out.`;
  } else if (d.top10HoldersPct <= 30) {
    holdScore = 12; holdStatus = 'warn';
    holdText = `The top 10 holders own ${d.top10HoldersPct.toFixed(2)}% of supply — fairly concentrated; if they sell together, the price will suffer.`;
  } else if (d.top10HoldersPct <= 40) {
    holdScore = 8; holdStatus = 'warn';
    holdText = `The top 10 holders own ${d.top10HoldersPct.toFixed(2)}% of supply — concentrated; a handful of wallets control the market.`;
  } else if (d.top10HoldersPct <= 50) {
    holdScore = 4; holdStatus = 'bad';
    holdText = `The top 10 holders own ${d.top10HoldersPct.toFixed(2)}% of supply — highly concentrated; the price depends on the decisions of a few people.`;
  } else {
    holdScore = 0; holdStatus = 'bad';
    holdText = `The top 10 holders own ${d.top10HoldersPct.toFixed(2)}% of supply — most of the supply is in a handful of wallets; dump risk is very high.`;
  }
  if (d.developerHoldingPct !== null) {
    holdText += ` The developer still holds ${d.developerHoldingPct}% of supply.`;
  }
  if (d.holdersCount !== null) {
    holdText += ` Total holders: ${d.holdersCount.toLocaleString('en-US')}.`;
  }
  factors.push({
    id: 'holders', label: 'Holder concentration', score: holdScore,
    weight: WEIGHTS.holders, status: holdStatus, explanation: holdText,
    sourceUrl: tokenUrl, sourceLabel: 'CoinGecko Token Info (/info)',
  });

  // --- 5. Sell pressure (15) ---
  let sellScore = 0;
  let sellStatus: FactorResult['status'] = 'unknown';
  let sellText: string;
  const totalTx = (d.buys24h ?? 0) + (d.sells24h ?? 0);
  if (d.buys24h !== null && d.sells24h !== null && totalTx > 0) {
    const sellRatio = d.sells24h / totalTx;
    const chg = d.priceChange24hPct !== null ? ` 24h price ${d.priceChange24hPct >= 0 ? 'up' : 'down'} ${Math.abs(d.priceChange24hPct).toFixed(1)}%.` : '';
    if (sellRatio <= 0.5) {
      sellScore = 15; sellStatus = 'ok';
      sellText = `Last 24h: ${d.buys24h.toLocaleString('en-US')} buys vs ${d.sells24h.toLocaleString('en-US')} sells — more buyers than sellers.${chg}`;
    } else if (sellRatio <= 0.6) {
      sellScore = 11; sellStatus = 'ok';
      sellText = `Last 24h: ${d.buys24h.toLocaleString('en-US')} buys vs ${d.sells24h.toLocaleString('en-US')} sells — slightly more sells, still normal.${chg}`;
    } else if (sellRatio <= 0.7) {
      sellScore = 7; sellStatus = 'warn';
      sellText = `Last 24h: ${d.buys24h.toLocaleString('en-US')} buys vs ${d.sells24h.toLocaleString('en-US')} sells — sellers starting to dominate.${chg}`;
    } else if (sellRatio <= 0.8) {
      sellScore = 3; sellStatus = 'warn';
      sellText = `Last 24h: ${d.buys24h.toLocaleString('en-US')} buys vs ${d.sells24h.toLocaleString('en-US')} sells — strong sell pressure, many are exiting.${chg}`;
    } else {
      sellScore = 0; sellStatus = 'bad';
      sellText = `Last 24h: ${d.buys24h.toLocaleString('en-US')} buys vs ${d.sells24h.toLocaleString('en-US')} sells — almost everyone is selling, almost no one is buying.${chg}`;
    }
    if (d.volume24hUsd !== null) {
      sellText += ` 24h volume: ${fmtUsd(d.volume24hUsd)}.`;
    }
  } else if (d.priceChange24hPct !== null) {
    const chg = d.priceChange24hPct;
    if (chg >= -5) { sellScore = 10; sellStatus = 'ok'; }
    else if (chg >= -20) { sellScore = 6; sellStatus = 'warn'; }
    else { sellScore = 2; sellStatus = 'bad'; }
    sellText = `Buy/sell transaction data is unavailable, but the 24h price is ${chg >= 0 ? 'up' : 'down'} ${Math.abs(chg).toFixed(1)}% — used as a momentum estimate.`;
  } else {
    sellText = 'Data unavailable — CoinGecko did not return 24h transactions or price movement for this token.';
  }
  factors.push({
    id: 'sellPressure', label: 'Sell pressure', score: sellScore,
    weight: WEIGHTS.sellPressure, status: sellStatus, explanation: sellText,
    sourceUrl: poolUrl, sourceLabel: 'GeckoTerminal — pool',
  });

  // --- Total + conservative caps ---
  let score = factors.reduce((sum, f) => sum + f.score, 0);
  let capped = false;
  let capReason: string | null = null;

  const securityMissing = d.mintAuthority === null && d.freezeAuthority === null;
  const almostNoData =
    d.liquidityUsd === null && d.top10HoldersPct === null && securityMissing;

  if (d.isHoneypot === true) {
    score = Math.min(score, 20);
    capped = true;
    capReason = 'Token detected as a honeypot — verdict is always "Avoid".';
  } else if (securityMissing || d.source === 'trending-partial' || almostNoData) {
    if (score > 69) score = 69;
    capped = true;
    capReason = securityMissing
      ? 'Security data (mint/freeze authority) unavailable — verdict capped at "Caution", never "Safe".'
      : 'Data is only partial (from trending pools, no security data) — verdict capped at "Caution".';
  }

  let verdict: Verdict;
  if (d.isHoneypot === true) verdict = 'Avoid';
  else if (score >= 70) verdict = 'Safe';
  else if (score >= 40) verdict = 'Caution';
  else verdict = 'Avoid';

  return { score, verdict, factors, capped, capReason };
}
