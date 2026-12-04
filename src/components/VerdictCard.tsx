import { useState } from 'react';
import { fmtAge, fmtPrice, fmtUsd, scoreToken } from '../lib/scoring';
import type { TokenCheckData } from '../lib/types';

const VERDICT_STYLE = {
  Safe: {
    badge: 'bg-emerald-500 text-emerald-950',
    bar: 'bg-emerald-500',
    ring: 'border-emerald-500/40',
    text: 'text-emerald-300',
  },
  Caution: {
    badge: 'bg-amber-400 text-amber-950',
    bar: 'bg-amber-400',
    ring: 'border-amber-400/40',
    text: 'text-amber-300',
  },
  Avoid: {
    badge: 'bg-red-500 text-red-50',
    bar: 'bg-red-500',
    ring: 'border-red-500/40',
    text: 'text-red-300',
  },
} as const;

const STATUS_DOT = {
  ok: 'bg-emerald-400',
  warn: 'bg-amber-400',
  bad: 'bg-red-400',
  unknown: 'bg-zinc-500',
} as const;

export default function VerdictCard({ data }: { data: TokenCheckData }) {
  const result = scoreToken(data);
  const style = VERDICT_STYLE[result.verdict];
  const [copied, setCopied] = useState(false);

  const shareUrl = `${window.location.origin}/v/${data.mint}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Clipboard unavailable (old browser / non-secure context): fall back
      // to selecting the URL text the user can copy manually.
      const el = document.getElementById('verdict-share-url');
      if (el) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  }

  return (
    <article
      className={`rounded-2xl border ${style.ring} bg-zinc-900 p-5 text-left shadow-xl sm:p-6`}
    >
      {/* Header: token + verdict */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-zinc-50">
            {data.symbol ?? 'Unknown token'}{' '}
            <span className="font-normal text-zinc-400">
              {data.name && data.name !== data.symbol ? `· ${data.name}` : ''}
            </span>
          </h2>
          <p className="mt-1 break-all font-mono text-xs text-zinc-500">
            {data.mint}
          </p>
        </div>
        <span
          className={`rounded-full px-4 py-1.5 text-sm font-bold ${style.badge}`}
        >
          {result.verdict}
        </span>
      </div>

      {/* Data-source banner */}
      <p
        className={`mt-4 rounded-lg px-3 py-2 text-xs leading-relaxed ${
          data.source === 'live'
            ? 'bg-emerald-500/10 text-emerald-300'
            : 'bg-amber-400/10 text-amber-300'
        }`}
      >
        {data.source === 'live'
          ? 'Live data from the CoinGecko API (via the ApeCheck proxy).'
          : 'Sample data (fixture) — not live data. The CoinGecko API key is not installed on the server yet, so this verdict uses sample data. Do not use it as a basis for buying.'}{' '}
        <span className="text-zinc-400">Data by CoinGecko API.</span>
      </p>

      {/* Score */}
      <div className="mt-5">
        <div className="flex items-baseline gap-2">
          <span className={`text-5xl font-extrabold ${style.text}`}>
            {result.score}
          </span>
          <span className="text-sm text-zinc-400">/ 100</span>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-zinc-800">
          <div
            className={`h-full rounded-full ${style.bar}`}
            style={{ width: `${result.score}%` }}
          />
        </div>
        {result.capped && result.capReason && (
          <p className="mt-3 rounded-lg bg-zinc-800 px-3 py-2 text-xs leading-relaxed text-amber-300">
            ⚠ {result.capReason}
          </p>
        )}
      </div>

      {/* Key numbers */}
      <dl className="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div className="rounded-lg bg-zinc-800/70 p-3">
          <dt className="text-xs text-zinc-400">Price</dt>
          <dd className="mt-1 font-semibold text-zinc-50">
            {fmtPrice(data.priceUsd)}
          </dd>
        </div>
        <div className="rounded-lg bg-zinc-800/70 p-3">
          <dt className="text-xs text-zinc-400">Liquidity</dt>
          <dd className="mt-1 font-semibold text-zinc-50">
            {fmtUsd(data.liquidityUsd)}
          </dd>
        </div>
        <div className="rounded-lg bg-zinc-800/70 p-3">
          <dt className="text-xs text-zinc-400">Pool age</dt>
          <dd className="mt-1 font-semibold text-zinc-50">
            {fmtAge(data.poolCreatedAt)}
          </dd>
        </div>
        <div className="rounded-lg bg-zinc-800/70 p-3">
          <dt className="text-xs text-zinc-400">Market cap</dt>
          <dd className="mt-1 font-semibold text-zinc-50">
            {fmtUsd(data.marketCapUsd ?? data.fdvUsd)}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-right text-[11px] text-zinc-500">
        Data by CoinGecko API
      </p>

      {/* Factors */}
      <h3 className="mt-6 text-sm font-bold uppercase tracking-wide text-zinc-300">
        Why this verdict?
      </h3>
      <ul className="mt-3 space-y-3">
        {result.factors.map((f) => (
          <li
            key={f.id}
            className="rounded-xl border border-zinc-800 bg-zinc-800/40 p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <span
                  className={`inline-block h-2.5 w-2.5 rounded-full ${STATUS_DOT[f.status]}`}
                />
                {f.label}
                {f.status === 'unknown' && (
                  <span className="rounded bg-zinc-700 px-1.5 py-0.5 text-[10px] font-bold text-zinc-300">
                    NO DATA
                  </span>
                )}
              </span>
              <span className="font-mono text-xs text-zinc-400">
                {f.score}/{f.weight}
              </span>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-300">
              {f.explanation}
            </p>
            <a
              href={f.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 inline-block text-xs text-sky-400 hover:underline"
            >
              See source: {f.sourceLabel} ↗
            </a>
          </li>
        ))}
      </ul>

      {/* Warnings */}
      {data.warnings.length > 0 && (
        <ul className="mt-4 space-y-1">
          {data.warnings.map((w, i) => (
            <li key={i} className="text-xs leading-relaxed text-zinc-500">
              • {w}
            </li>
          ))}
        </ul>
      )}

      {/* Share */}
      <div className="mt-6 flex flex-col gap-2 border-t border-zinc-800 pt-4 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={copyLink}
          className="rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-400"
        >
          {copied ? '✓ Link copied!' : 'Copy verdict link'}
        </button>
        <p
          id="verdict-share-url"
          className="break-all font-mono text-xs text-zinc-500"
        >
          {shareUrl}
        </p>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
        Not financial advice. The verdict is computed from the CoinGecko data
        available at check time — always do your own research before buying. Data by
        CoinGecko API.
      </p>
    </article>
  );
}
