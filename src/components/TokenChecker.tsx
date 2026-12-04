import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchCheck } from '../lib/api';
import { EXAMPLE_TOKENS } from '../lib/fixtures';
import type { CheckResult } from '../lib/types';
import { isValidMint, mintValidationError } from '../lib/validate';
import VerdictCard from './VerdictCard';

interface TokenCheckerProps {
  /** Pre-fill the input (used by /v/:mint). */
  initialMint?: string;
  /** Run the check immediately on mount when initialMint is valid. */
  autoCheck?: boolean;
  /** Keep the URL in sync with the checked mint (home page only). */
  navigateOnCheck?: boolean;
}

export default function TokenChecker({
  initialMint = '',
  autoCheck = false,
  navigateOnCheck = false,
}: TokenCheckerProps) {
  const [input, setInput] = useState(initialMint);
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);
  const navigate = useNavigate();
  const didAutoCheck = useRef(false);

  const runCheck = useCallback(async (mint: string) => {
    const trimmed = mint.trim();
    const err = mintValidationError(trimmed);
    if (err) {
      setFormError(err);
      setResult(null);
      return;
    }
    setFormError(null);
    setLoading(true);
    setResult(null);
    const res = await fetchCheck(trimmed);
    setResult(res);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (autoCheck && initialMint && isValidMint(initialMint) && !didAutoCheck.current) {
      didAutoCheck.current = true;
      void runCheck(initialMint);
    }
  }, [autoCheck, initialMint, runCheck]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (mintValidationError(trimmed)) {
      void runCheck(trimmed);
      return;
    }
    if (navigateOnCheck) {
      navigate(`/v/${trimmed}`);
    } else {
      void runCheck(trimmed);
    }
  }

  function tryExample(mint: string) {
    setInput(mint);
    if (navigateOnCheck) {
      navigate(`/v/${mint}`);
    } else {
      void runCheck(mint);
    }
  }

  return (
    <div>
      <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="mint-input" className="sr-only">
          Solana token address
        </label>
        <input
          id="mint-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Paste a Solana token address here… (e.g. DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263)"
          spellCheck={false}
          autoComplete="off"
          className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          {loading ? 'Checking…' : 'Check token'}
        </button>
      </form>

      {formError && (
        <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {formError}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-zinc-400">Try an example:</span>
        {EXAMPLE_TOKENS.map((t) => (
          <button
            key={t.mint}
            type="button"
            onClick={() => tryExample(t.mint)}
            className="rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1.5 font-semibold text-zinc-200 hover:border-sky-400 hover:text-sky-300"
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading && (
        <div className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center text-sm text-zinc-400">
          Fetching data from the CoinGecko API…
          <p className="mt-1 text-xs text-zinc-500">Data by CoinGecko API</p>
        </div>
      )}

      {result?.kind === 'error' && (
        <div className="mt-6 rounded-2xl border border-red-500/40 bg-red-500/10 p-5 text-left">
          <p className="font-bold text-red-300">
            Could not check this token.
          </p>
          <p className="mt-1 text-sm leading-relaxed text-zinc-300">
            {result.error.message}
          </p>
          {result.error.hint && (
            <p className="mt-1 text-sm leading-relaxed text-zinc-400">
              {result.error.hint}
            </p>
          )}
          <p className="mt-2 font-mono text-xs text-zinc-500">
            Code: {result.error.code}
          </p>
        </div>
      )}

      {(result?.kind === 'live' || result?.kind === 'fixture') && (
        <div className="mt-6">
          <VerdictCard data={result.data} />
        </div>
      )}
    </div>
  );
}
