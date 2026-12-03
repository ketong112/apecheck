import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import Home from './pages/Home';
import VerdictPage from './pages/VerdictPage';

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-[#0f1115] text-zinc-200">
        <header className="border-b border-zinc-800">
          <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
            <Link to="/" className="text-xl font-extrabold tracking-tight text-zinc-50">
              🦍 Ape<span className="text-emerald-400">Check</span>
            </Link>
            <nav className="flex items-center gap-4 text-sm">
              <a
                href="https://github.com/ketong112/apecheck"
                target="_blank"
                rel="noreferrer"
                className="text-zinc-400 hover:text-zinc-100"
              >
                GitHub
              </a>
              <span className="hidden text-xs text-zinc-500 sm:inline">
                Data by CoinGecko API
              </span>
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-3xl px-4 pb-16">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/v/:mint" element={<VerdictPage />} />
            <Route
              path="*"
              element={
                <div className="pt-10 text-center">
                  <p className="text-lg font-bold text-zinc-100">
                    Halaman tidak ditemukan.
                  </p>
                  <Link to="/" className="mt-2 inline-block text-sky-400 hover:underline">
                    Kembali ke beranda
                  </Link>
                </div>
              }
            />
          </Routes>
        </main>

        <footer className="border-t border-zinc-800">
          <div className="mx-auto max-w-3xl px-4 py-6 text-center text-xs leading-relaxed text-zinc-500">
            <p>
              ApeCheck — cek token Solana sebelum beli, dalam bahasa biasa.
            </p>
            <p className="mt-1">
              Data by CoinGecko API · Dibuat oleh ardi ketong untuk Long Tail:
              a CoinGecko API Hackathon on Solana (Track Consumer Apps).
            </p>
            <p className="mt-1">
              Bukan saran finansial. Verdict adalah ringkasan data, bukan
              jaminan — selalu riset sendiri.
            </p>
          </div>
        </footer>
      </div>
    </BrowserRouter>
  );
}
