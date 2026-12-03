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
 * Verdict thresholds: >= 70 Aman, 40–69 Hati-hati, < 40 Hindari.
 *
 * Conservative defaults (never "Aman" on thin data):
 * - If mint/freeze authority data is missing -> verdict capped at
 *   "Hati-hati" (score capped at 69), factor shown as "data tidak tersedia".
 * - If the token is flagged a honeypot -> "Hindari", always.
 * - If the data comes from trending pools only (no security data at all)
 *   -> verdict capped at "Hati-hati".
 * - If almost nothing is known (no liquidity, no holders, no authority)
 *   -> "Hati-hati", never "Aman".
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
  if (n === null || Number.isNaN(n)) return 'tidak diketahui';
  if (n >= 1_000_000) return `US$${(n / 1_000_000).toFixed(2)} jt`;
  if (n >= 1_000) return `US$${(n / 1_000).toFixed(1)} rb`;
  if (n >= 1) return `US$${n.toFixed(2)}`;
  return `US$${n.toFixed(6)}`;
}

export function fmtPrice(n: number | null): string {
  if (n === null || Number.isNaN(n)) return 'tidak diketahui';
  if (n >= 1) return `US$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  return `US$${n.toFixed(8)}`;
}

export function fmtAge(iso: string | null, nowMs = Date.now()): string {
  if (!iso) return 'tidak diketahui';
  const ms = nowMs - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 0) return 'tidak diketahui';
  const days = ms / 86_400_000;
  if (days >= 365) return `${(days / 365).toFixed(1)} tahun`;
  if (days >= 30) return `${Math.floor(days)} hari`;
  if (days >= 1) return `${days.toFixed(1)} hari`;
  const hours = ms / 3_600_000;
  if (hours >= 1) return `${hours.toFixed(1)} jam`;
  return `${Math.max(1, Math.round(ms / 60_000))} menit`;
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

  // --- 1. Likuiditas (25) ---
  let liqScore = 0;
  let liqStatus: FactorResult['status'] = 'unknown';
  let liqText: string;
  if (d.liquidityUsd === null) {
    liqText = 'Likuiditas pool tidak diketahui dari data CoinGecko — tidak bisa menilai seberapa mudah token ini dijual tanpa harga jatuh.';
  } else if (d.liquidityUsd >= 1_000_000) {
    liqScore = 25; liqStatus = 'ok';
    liqText = `Likuiditas pool terbesar ${fmtUsd(d.liquidityUsd)} — cukup dalam, order kecil biasanya tidak menggerakkan harga jauh.`;
  } else if (d.liquidityUsd >= 250_000) {
    liqScore = 20; liqStatus = 'ok';
    liqText = `Likuiditas pool terbesar ${fmtUsd(d.liquidityUsd)} — lumayan, tapi order besar masih bisa menggerakkan harga.`;
  } else if (d.liquidityUsd >= 50_000) {
    liqScore = 14; liqStatus = 'warn';
    liqText = `Likuiditas pool terbesar cuma ${fmtUsd(d.liquidityUsd)} — tipis. Jual dalam jumlah agak besar bisa bikin harga turun tajam.`;
  } else if (d.liquidityUsd >= 10_000) {
    liqScore = 8; liqStatus = 'warn';
    liqText = `Likuiditas pool terbesar cuma ${fmtUsd(d.liquidityUsd)} — sangat tipis, harga gampang digoyang.`;
  } else {
    liqScore = 4; liqStatus = 'bad';
    liqText = `Likuiditas pool terbesar cuma ${fmtUsd(d.liquidityUsd)} — praktis tidak ada pasarnya, keluar posisi bisa sangat sulit.`;
  }
  factors.push({
    id: 'liquidity', label: 'Likuiditas', score: liqScore,
    weight: WEIGHTS.liquidity, status: liqStatus, explanation: liqText,
    sourceUrl: poolUrl, sourceLabel: 'GeckoTerminal — pool',
  });

  // --- 2. Umur pool (15) ---
  const days = ageDays(d.poolCreatedAt);
  let ageScore = 0;
  let ageStatus: FactorResult['status'] = 'unknown';
  let ageText: string;
  if (days === null) {
    ageText = 'Umur pool tidak diketahui — tidak bisa menilai apakah token ini sudah teruji waktu atau baru lahir kemarin.';
  } else if (days >= 180) {
    ageScore = 15; ageStatus = 'ok';
    ageText = `Pool sudah berumur ${fmtAge(d.poolCreatedAt)} — sudah melewati banyak kondisi pasar.`;
  } else if (days >= 90) {
    ageScore = 13; ageStatus = 'ok';
    ageText = `Pool sudah berumur ${fmtAge(d.poolCreatedAt)} — cukup lama untuk token kripto.`;
  } else if (days >= 30) {
    ageScore = 10; ageStatus = 'ok';
    ageText = `Pool berumur ${fmtAge(d.poolCreatedAt)} — masih muda, tapi sudah lewat sebulan.`;
  } else if (days >= 7) {
    ageScore = 6; ageStatus = 'warn';
    ageText = `Pool baru berumur ${fmtAge(d.poolCreatedAt)} — masih sangat muda, riwayatnya belum teruji.`;
  } else if (days >= 1) {
    ageScore = 3; ageStatus = 'warn';
    ageText = `Pool baru berumur ${fmtAge(d.poolCreatedAt)} — token yang baru lahir seperti ini paling rawan rug pull.`;
  } else {
    ageScore = 1; ageStatus = 'bad';
    ageText = `Pool baru berumur ${fmtAge(d.poolCreatedAt)} — token yang baru lahir hitungan jam, risiko tertinggi.`;
  }
  factors.push({
    id: 'poolAge', label: 'Umur pool', score: ageScore,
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
    authText = 'Token ini terdeteksi honeypot oleh CoinGecko — kemungkinan besar token tidak bisa dijual kembali setelah dibeli. Jangan beli.';
  } else if (d.mintAuthority === null && d.freezeAuthority === null) {
    authText = 'Data tidak tersedia — CoinGecko tidak mengembalikan status mint/freeze authority untuk token ini, jadi faktor keamanan ini tidak bisa dinilai. Verdict dibatasi maksimal "Hati-hati".';
  } else if (mintRevoked && freezeRevoked) {
    authScore = 25; authStatus = 'ok';
    authText = 'Mint authority dan freeze authority sudah dicabut — kreator tidak bisa mencetak token baru seenaknya atau membekukan token di wallet kamu.';
  } else if (mintRevoked || freezeRevoked) {
    authScore = 15; authStatus = 'warn';
    authText = mintRevoked
      ? 'Mint authority sudah dicabut, tapi freeze authority masih hidup — kreator masih bisa membekukan token di wallet kamu.'
      : 'Freeze authority sudah dicabut, tapi mint authority masih hidup — kreator masih bisa mencetak token baru dan mengencerkan hargamu.';
  } else {
    authScore = 0; authStatus = 'bad';
    authText = 'Mint authority DAN freeze authority masih hidup — kreator bisa mencetak token baru kapan saja dan membekukan token di wallet kamu. Ini bendera merah besar.';
  }
  const gtNote = d.gtScore !== null ? ` Skor kepercayaan GeckoTerminal: ${d.gtScore}/100.` : '';
  if (authText && d.gtScore !== null && d.isHoneypot !== true) {
    authText += gtNote;
  }
  factors.push({
    id: 'authority', label: 'Mint / freeze authority', score: authScore,
    weight: WEIGHTS.authority, status: authStatus, explanation: authText,
    sourceUrl: tokenUrl, sourceLabel: 'CoinGecko Token Info (/info)',
  });

  // --- 4. Konsentrasi holder (20) ---
  let holdScore = 0;
  let holdStatus: FactorResult['status'] = 'unknown';
  let holdText: string;
  if (d.top10HoldersPct === null) {
    holdText = 'Data tidak tersedia — distribusi holder tidak dikembalikan CoinGecko untuk token ini, jadi konsentrasi kepemilikan tidak bisa dinilai.';
  } else if (d.top10HoldersPct <= 10) {
    holdScore = 20; holdStatus = 'ok';
    holdText = `10 holder terbesar cuma pegang ${d.top10HoldersPct.toFixed(2)}% supply — kepemilikan tersebar, satu holder tidak bisa menjatuhkan harga sendirian.`;
  } else if (d.top10HoldersPct <= 20) {
    holdScore = 16; holdStatus = 'ok';
    holdText = `10 holder terbesar pegang ${d.top10HoldersPct.toFixed(2)}% supply — masih cukup tersebar.`;
  } else if (d.top10HoldersPct <= 30) {
    holdScore = 12; holdStatus = 'warn';
    holdText = `10 holder terbesar pegang ${d.top10HoldersPct.toFixed(2)}% supply — cukup terkonsentrasi, jual bareng mereka bisa menekan harga.`;
  } else if (d.top10HoldersPct <= 40) {
    holdScore = 8; holdStatus = 'warn';
    holdText = `10 holder terbesar pegang ${d.top10HoldersPct.toFixed(2)}% supply — terkonsentrasi, segelintir wallet menguasai pasar.`;
  } else if (d.top10HoldersPct <= 50) {
    holdScore = 4; holdStatus = 'bad';
    holdText = `10 holder terbesar pegang ${d.top10HoldersPct.toFixed(2)}% supply — sangat terkonsentrasi, harga tergantung keputusan segelintir orang.`;
  } else {
    holdScore = 0; holdStatus = 'bad';
    holdText = `10 holder terbesar pegang ${d.top10HoldersPct.toFixed(2)}% supply — mayoritas supply di tangan segelintir wallet, risiko dump sangat tinggi.`;
  }
  if (d.developerHoldingPct !== null) {
    holdText += ` Developer masih pegang ${d.developerHoldingPct}% supply.`;
  }
  if (d.holdersCount !== null) {
    holdText += ` Total holder: ${d.holdersCount.toLocaleString('en-US')}.`;
  }
  factors.push({
    id: 'holders', label: 'Konsentrasi holder', score: holdScore,
    weight: WEIGHTS.holders, status: holdStatus, explanation: holdText,
    sourceUrl: tokenUrl, sourceLabel: 'CoinGecko Token Info (/info)',
  });

  // --- 5. Tekanan jual (15) ---
  let sellScore = 0;
  let sellStatus: FactorResult['status'] = 'unknown';
  let sellText: string;
  const totalTx = (d.buys24h ?? 0) + (d.sells24h ?? 0);
  if (d.buys24h !== null && d.sells24h !== null && totalTx > 0) {
    const sellRatio = d.sells24h / totalTx;
    const chg = d.priceChange24hPct !== null ? ` Harga 24 jam ${d.priceChange24hPct >= 0 ? 'naik' : 'turun'} ${Math.abs(d.priceChange24hPct).toFixed(1)}%.` : '';
    if (sellRatio <= 0.5) {
      sellScore = 15; sellStatus = 'ok';
      sellText = `24 jam terakhir: ${d.buys24h.toLocaleString('en-US')} beli vs ${d.sells24h.toLocaleString('en-US')} jual — pembeli lebih banyak dari penjual.${chg}`;
    } else if (sellRatio <= 0.6) {
      sellScore = 11; sellStatus = 'ok';
      sellText = `24 jam terakhir: ${d.buys24h.toLocaleString('en-US')} beli vs ${d.sells24h.toLocaleString('en-US')} jual — jual sedikit lebih banyak, masih wajar.${chg}`;
    } else if (sellRatio <= 0.7) {
      sellScore = 7; sellStatus = 'warn';
      sellText = `24 jam terakhir: ${d.buys24h.toLocaleString('en-US')} beli vs ${d.sells24h.toLocaleString('en-US')} jual — penjual mulai dominan.${chg}`;
    } else if (sellRatio <= 0.8) {
      sellScore = 3; sellStatus = 'warn';
      sellText = `24 jam terakhir: ${d.buys24h.toLocaleString('en-US')} beli vs ${d.sells24h.toLocaleString('en-US')} jual — tekanan jual kuat, banyak yang keluar.${chg}`;
    } else {
      sellScore = 0; sellStatus = 'bad';
      sellText = `24 jam terakhir: ${d.buys24h.toLocaleString('en-US')} beli vs ${d.sells24h.toLocaleString('en-US')} jual — hampir semua orang jual, hampir tidak ada yang beli.${chg}`;
    }
    if (d.volume24hUsd !== null) {
      sellText += ` Volume 24 jam: ${fmtUsd(d.volume24hUsd)}.`;
    }
  } else if (d.priceChange24hPct !== null) {
    const chg = d.priceChange24hPct;
    if (chg >= -5) { sellScore = 10; sellStatus = 'ok'; }
    else if (chg >= -20) { sellScore = 6; sellStatus = 'warn'; }
    else { sellScore = 2; sellStatus = 'bad'; }
    sellText = `Data transaksi beli/jual tidak tersedia, tapi harga 24 jam ${chg >= 0 ? 'naik' : 'turun'} ${Math.abs(chg).toFixed(1)}% — dipakai sebagai perkiraan momentum.`;
  } else {
    sellText = 'Data tidak tersedia — transaksi dan pergerakan harga 24 jam tidak dikembalikan CoinGecko untuk token ini.';
  }
  factors.push({
    id: 'sellPressure', label: 'Tekanan jual', score: sellScore,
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
    capReason = 'Token terdeteksi honeypot — verdict selalu "Hindari".';
  } else if (securityMissing || d.source === 'trending-partial' || almostNoData) {
    if (score > 69) score = 69;
    capped = true;
    capReason = securityMissing
      ? 'Data keamanan (mint/freeze authority) tidak tersedia — verdict dibatasi maksimal "Hati-hati", tidak pernah "Aman".'
      : 'Data hanya parsial (dari trending pools, tanpa data keamanan) — verdict dibatasi maksimal "Hati-hati".';
  }

  let verdict: Verdict;
  if (d.isHoneypot === true) verdict = 'Hindari';
  else if (score >= 70) verdict = 'Aman';
  else if (score >= 40) verdict = 'Hati-hati';
  else verdict = 'Hindari';

  return { score, verdict, factors, capped, capReason };
}
