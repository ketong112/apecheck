import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import TokenChecker from '../components/TokenChecker';
import { fetchTrending } from '../lib/api';
import { fmtAge, fmtUsd } from '../lib/scoring';
import type { TrendingPool } from '../lib/types';

const FACTORS = [
  { label: 'Likuiditas', weight: 25, desc: 'Seberapa dalam pool terbesarnya — makin dalam, makin susah harganya digoyang.' },
  { label: 'Umur pool', weight: 15, desc: 'Sudah berapa lama pool-nya hidup — token baru lahir jauh lebih rawan rug pull.' },
  { label: 'Mint / freeze authority', weight: 25, desc: 'Apakah kreator masih bisa mencetak token baru atau membekukan token di wallet kamu.' },
  { label: 'Konsentrasi holder', weight: 20, desc: 'Berapa persen supply dipegang 10 holder terbesar — makin terkonsentrasi, makin gampang di-dump.' },
  { label: 'Tekanan jual', weight: 15, desc: 'Beli vs jual 24 jam terakhir + pergerakan harga — siapa yang sedang keluar.' },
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
          Cek token Solana <span className="text-emerald-400">sebelum beli</span>.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-zinc-400">
          Tempel alamat token, dapat verdict <strong className="text-zinc-200">Aman / Hati-hati / Hindari</strong> +
          skor 0–100 + alasan dalam bahasa biasa — dihitung dari data CoinGecko.
          Gratis, tanpa login, tanpa wallet.
        </p>
      </section>

      {/* Checker */}
      <section>
        <TokenChecker navigateOnCheck />
        <p className="mt-3 text-center text-xs text-zinc-500">
          Data by CoinGecko API · Verdict dihitung dari data live saat dicek — bukan saran finansial.
        </p>
      </section>

      {/* Trending */}
      <section>
        <h2 className="text-lg font-bold text-zinc-50">
          🔥 Lagi trending di Solana
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          Pool paling ramai menurut CoinGecko — klik untuk cek verdict-nya.
          Data by CoinGecko API.
        </p>
        {trendingLoading && (
          <p className="mt-4 text-sm text-zinc-500">Memuat daftar trending…</p>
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
                      Likuiditas {fmtUsd(p.liquidityUsd)}
                    </span>
                    <span
                      className={
                        (p.priceChange24hPct ?? 0) >= 0
                          ? 'text-emerald-400'
                          : 'text-red-400'
                      }
                    >
                      24j: {p.priceChange24hPct !== null ? `${p.priceChange24hPct.toFixed(1)}%` : '—'}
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
        <h2 className="text-lg font-bold text-zinc-50">Cara kerja skornya</h2>
        <p className="mt-1 text-sm leading-relaxed text-zinc-400">
          Skor 0–100 dari 5 faktor. ≥70 = Aman, 40–69 = Hati-hati, &lt;40 =
          Hindari. Rumus lengkapnya terbuka di README repo ini.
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
          Aturan konservatif: kalau data keamanan (mint/freeze authority) tidak
          tersedia, verdict maksimal “Hati-hati” — tidak pernah “Aman”.
          Kalau datanya hampir tidak ada sama sekali, sama: “Hati-hati”.
        </p>
      </section>
    </div>
  );
}
