import { Link, useParams } from 'react-router-dom';
import TokenChecker from '../components/TokenChecker';
import { mintValidationError } from '../lib/validate';

/**
 * Shareable verdict page: /v/<mint>
 * Fetches live data again on every visit — no login, no account.
 * The link works in a clean tab: whoever opens it gets a fresh check.
 */
export default function VerdictPage() {
  const { mint = '' } = useParams<{ mint: string }>();
  const error = mintValidationError(mint);

  return (
    <div className="space-y-6 pt-6">
      <Link to="/" className="text-sm text-sky-400 hover:underline">
        ← Cek token lain
      </Link>
      <h1 className="text-2xl font-extrabold text-zinc-50">
        Verdict token
      </h1>
      {error ? (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-5">
          <p className="font-bold text-red-300">Alamat token tidak valid.</p>
          <p className="mt-1 text-sm text-zinc-300">{error}</p>
          <p className="mt-3 break-all font-mono text-xs text-zinc-500">
            {mint}
          </p>
        </div>
      ) : (
        <TokenChecker initialMint={mint} autoCheck />
      )}
      <p className="text-center text-xs text-zinc-500">
        Data by CoinGecko API · Link verdict ini bisa dibagikan ke siapa pun —
        dibuka tanpa login dan datanya diambil ulang secara live.
      </p>
    </div>
  );
}
