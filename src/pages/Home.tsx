import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import TokenChecker from '../components/TokenChecker';
import { fetchTrending } from '../lib/api';
import { fmtAge, fmtUsd } from '../lib/scoring';
import type { TrendingPool } from '../lib/types';

const FACTORS = [
  { label: 'Liquidity', weight: 25, desc: 'How deep the largest pool is — the deeper it is, the harder the price is to push around.' },
  { label: 'Pool age', weight: 15, desc: 'How long the pool has been live — brand-new tokens are far more rug-pull-prone.' },
  { label: 'Mint / freeze authority', weight: 25, desc: 'Whether the creator can still mint new tokens or freeze tokens in your wallet.' },
  { label: 'Holder concentration', weight: 20, desc: 'What share of supply the top 10 holders own — the more concentrated, the easier a dump.' },
  { label: 'Sell pressure', weight: 15, desc: 'Buys vs sells in the last 24h + price movement — who is exiting.' },
];

export default function Home() {
  const [trending, setTrending] = useState<TrendingPool[]>([]);
  const [trendingError, setTrendingError] = useState<string | null>(null);
  const [trendingLoading, setTrendingLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    fetchTrending().then(({ pools, error }) => {
      if (!alive) return;
      setTrending(pools);
      setTrendingError(error);
      setTrendingLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="space-y-10">
      {/* Hero */}
      <section className="pt-6 text-center">
        <h1 className="text-4xl font-extrabold tracking-tight text-zinc-50 sm:text-5xl">
          Check a Solana token <span className="text-emerald-400">before you buy</span>.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-zinc-400">
          Paste a token address and get a verdict <strong className="text-zinc-200">Safe / Caution / Avoid</strong> +
          a 0–100 score + plain-language reasons — computed from CoinGecko data.
          Free, no login, no wallet.
        </p>
      </section>

      {/* Checker */}
      <section>
        <TokenChecker navigateOnCheck />
        <p className="mt-3 text-center text-xs text-zinc-500">
          Data by CoinGecko API · Verdicts are computed from live data at check time — not financial advice.
        </p>
      </section>

      {/* Trending */}
      <section>
        <h2 className="text-lg font-bold text-zinc-50">
          🔥 Trending on Solana
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          The busiest pools according to CoinGecko — click to check a verdict.
          Data by CoinGecko API.
        </p>
        {trendingLoading && (
          <p className="mt-4 text-sm text-zinc-500">Loading trending list…</p>
        )}
        {trendingError && !trendingLoading && (
          <p className="mt-4 rounded-lg bg-zinc-900 px-3 py-2 text-sm text-zinc-400">
            {trendingError}
          </p>
        )}
        {!trendingLoading && trending.length > 0 && (
          <ul className="mt-4 divide-y divide-zinc-800 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
            {trending.map((p) => (
              <li key={p.mint}>
                <Link
                  to={`/v/${p.mint}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-zinc-800/60"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-zinc-100">
                      {p.name}
                    </span>
                    <span className="block font-mono text-xs text-zinc-500">
                      {p.mint.slice(0, 12)}… · pool {fmtAge(p.poolCreatedAt)}
                    </span>
                  </span>
                  <span className="text-right text-sm">
                    <span className="block font-semibold text-zinc-100">
                      Liquidity {fmtUsd(p.liquidityUsd)}
                    </span>
                    <span
                      className={
                        (p.priceChange24hPct ?? 0) >= 0
                          ? 'text-emerald-400'
                          : 'text-red-400'
                      }
                    >
                      24h: {p.priceChange24hPct !== null ? `${p.priceChange24hPct.toFixed(1)}%` : '—'}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* How it works */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 sm:p-6">
        <h2 className="text-lg font-bold text-zinc-50">How the score works</h2>
        <p className="mt-1 text-sm leading-relaxed text-zinc-400">
          A 0–100 score from 5 factors. ≥70 = Safe, 40–69 = Caution, &lt;40 =
          Avoid. The full formula is public in this repo's README.
        </p>
        <ul className="mt-4 space-y-3">
          {FACTORS.map((f) => (
            <li key={f.label} className="flex gap-3 text-sm">
              <span className="w-14 shrink-0 rounded-lg bg-zinc-800 px-2 py-1 text-center font-mono font-bold text-emerald-300">
                {f.weight}
              </span>
              <span>
                <strong className="text-zinc-100">{f.label}.</strong>{' '}
                <span className="text-zinc-400">{f.desc}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-4 rounded-lg bg-amber-400/10 px-3 py-2 text-sm leading-relaxed text-amber-300">
          Conservative rule: if security data (mint/freeze authority) is
          unavailable, the verdict is capped at “Caution” — never “Safe”.
          If there is almost no data at all, same: “Caution”.
        </p>
      </section>
    </div>
  );
}
