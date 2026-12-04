# ApeCheck — Cek Token Solana Sebelum Beli

**Long Tail: a CoinGecko API Hackathon on Solana — Track: Consumer Apps**

Tempel alamat token Solana → dapat verdict **Aman / Hati-hati / Hindari** +
skor 0–100 + alasan dalam bahasa biasa (likuiditas, umur pool, mint/freeze
authority, konsentrasi holder, tekanan jual) — lengkap dengan angka dan link
sumber. Gratis, tanpa login, tanpa wallet.

- **Live demo:** https://apecheck-three.vercel.app/
- **Video demo (≤3 menit):** https://www.youtube.com/watch?v=1sNvk4W-GUY
- **Dibuat oleh:** ardi ketong

> Bukan saran finansial. Verdict adalah ringkasan data CoinGecko yang
> tersedia saat dicek — selalu riset sendiri sebelum beli.

---

## Cara pakai

1. Buka app, tempel alamat token Solana (base58, 32–44 karakter).
2. Klik **Cek token**. Verdict + skor + alasan per faktor muncul dalam
   hitungan detik.
3. Klik **Salin link verdict** untuk membagikan `/v/<mint>` — siapa pun yang
   membuka link itu mendapat pengecekan ulang secara live, tanpa login.
4. Tidak punya alamat? Klik **coba contoh**: SOL, BONK, atau USDC.

Halaman beranda juga menampilkan pool Solana yang lagi trending (data live
CoinGecko, tanpa perlu API key) — klik salah satunya untuk cek verdict-nya.

## Setup

```bash
npm install
cp .env.example .env   # lalu isi COINGECKO_API_KEY (lihat bawah)
npm run dev            # http://localhost:5173
npm run build          # build production (tsc + vite)
```

### API key CoinGecko (Analyst plan)

Endpoint onchain CoinGecko adalah **Pro-only** dan butuh kunci Analyst dari
formulir akses API hackathon (batas isi: **13 Des 2026 06:59 WIB** / 12 Des
23:59 UTC; kunci dikirim lewat email, aktif sampai 31 Des 2026).

```bash
# .env (JANGAN pernah commit file ini)
COINGECKO_API_KEY=<your-analyst-key-here>
```

Di Vercel: set `COINGECKO_API_KEY` di Project Settings → Environment
Variables (Production), lalu re-deploy.

**Tanpa kunci, app tetap jalan dalam mode fixture/dev** (lihat bawah) —
proxy menjawab `503 NO_API_KEY` dengan pesan jelas, bukan crash, dan UI
memakai data contoh untuk token SOL / BONK / USDC, dengan label jelas
"data contoh (fixture) — bukan data live".

### Deploy (Vercel)

```bash
npx vercel --prod
```

`vercel.json` sudah berisi rewrite agar link verdict `/v/<mint>` dibuka
sebagai SPA. Jangan deploy tanpa `COINGECKO_API_KEY` kalau mau verdict live;
tanpa key, yang jalan hanya daftar trending + fixture contoh.

## How CoinGecko API is used

CoinGecko API adalah jantung ApeCheck — kalau API dicopot, app tidak bisa
memberi verdict. **Semua panggilan CoinGecko lewat satu serverless proxy
(`api/check.ts`)**; kunci hanya ada di environment server dan tidak pernah
menyentuh kode client atau repo.

| Data yang dipakai | Endpoint CoinGecko | Untuk faktor |
|---|---|---|
| Token Info: `mint_authority`, `freeze_authority`, `is_honeypot`, `gt_score`, `holders.distribution_percentage` (top_10), `developer_holding_percentage`, `holders.count` | `GET /onchain/networks/solana/tokens/{address}/info` | Mint/freeze authority, konsentrasi holder |
| Token Data: harga, `fdv_usd`, `market_cap_usd`, supply | `GET /onchain/networks/solana/tokens/{address}` | Angka kunci di kartu verdict |
| Pools per token: pool terbesar (`reserve_in_usd`, `pool_created_at`, `volume_usd.h24`, `price_change_percentage.h24`, `transactions.h24` buys/sells) | `GET /onchain/networks/solana/tokens/{address}/pools` | Likuiditas, umur pool, tekanan jual |
| Top holders per alamat | `GET /onchain/networks/solana/tokens/{address}/top_holders` | Konsentrasi holder (pelengkap /info) |
| Harga SOL | `GET /simple/price?ids=solana&vs_currencies=usd` | Harga wSOL (kasus khusus, lihat bawah) |
| Trending pools Solana | `GET /onchain/networks/solana/trending_pools` | Discovery di beranda — **jalan tanpa key** |

**Koreksi penting dari smoke test (3 Des 2026):** field keamanan
(`mint_authority`, `freeze_authority`, `is_honeypot`, `gt_score`,
distribusi holder) **TIDAK** ada di `/tokens/{address}` ("Token Data" —
hanya harga/supply/volume). Field itu adanya di varian **`/info`**.
Memakai endpoint yang salah berarti kehilangan faktor verdict terpenting
secara diam-diam — proxy ApeCheck memakai `/info`.

**Atribusi:** "Data by CoinGecko API" tampil di kartu verdict, di bawah
angka kunci, di daftar trending, dan di footer — di mana pun data
ditampilkan.

### Temuan smoke test (Demo API, tanpa key — 3 Des 2026)

Diuji dengan `curl` dari VM (tanpa key) terhadap SOL, BONK, dan token tipis
`ishoespeed`:

- Semua endpoint onchain inti (`token_price`, Token Data, `/info`,
  `top_holders`, `pools`, `new_pools`, daftar `pools`, `/onchain/search/pools`)
  mengembalikan **401** tanpa key. Demo API **tidak bisa** dipakai untuk
  prototype end-to-end.
- Satu-satunya yang jalan tanpa key: **`trending_pools` (200)** — dipakai
  untuk discovery + verdict parsial (likuiditas + umur pool + momentum).
- **Anomali wSOL:** panggilan onchain yang hanya memakai alamat wSOL
  (`Sosha1...2`) mengembalikan HTTP 000 (empty reply), terulang di 4
  endpoint berbeda. Karena itu harga SOL diambil dari `/simple/price`
  (terbukti 200), bukan dari endpoint onchain.

### Mode fixture / dev

Sampai kunci Analyst tiba, UI + logika skor berjalan di atas payload contoh
di `src/lib/fixtures.ts` (SOL, BONK, USDC) — dibentuk mengikuti skema
respons CoinGecko di docs (contoh Token Info WOJAK), dengan harga SOL/BONK
dari smoke test `/simple/price` (SOL $67,02; BONK $0,00000211, 3 Des 2026).
Fixture selalu diberi label jelas di UI dan **tidak pernah** disajikan
sebagai data live. Begitu proxy punya key, data live selalu menang dan
fixture tidak dipakai.

## How Solana is used

- **Data onchain Solana** (`network=solana` di semua endpoint CoinGecko
  onchain) adalah integrasi Solana ApeCheck: pool, harga, holder, dan
  keamanan token semuanya dibaca dari jaringan Solana.
- **Alamat token** adalah alamat mint Solana (base58, 32–44 karakter) —
  divalidasi di client (`src/lib/validate.ts`) dan di proxy.
- **Kasus khusus wSOL:** harga Wrapped SOL diambil dari `/simple/price`,
  karena endpoint onchain mengembalikan empty reply untuk mint wSOL saja
  (temuan smoke test di atas).
- **Pass ini:** tanpa database, tanpa LLM, tanpa wallet connect. Wallet
  connect ("cek token di wallet kamu") adalah penguat opsional kalau waktu
  tersisa — bukan syarat verdict.

## Rumus skor (transparan)

Skor 0–100, jumlah dari 5 faktor. Verdict: **≥70 Aman, 40–69 Hati-hati,
<40 Hindari.** Logika lengkap: `src/lib/scoring.ts`.

| Faktor | Bobot | Cara hitung (ringkas) |
|---|---|---|
| Likuiditas | 25 | Pool terbesar ≥$1 jt → 25; ≥$250 rb → 20; ≥$50 rb → 14; ≥$10 rb → 8; >0 → 4; tidak ada data → 0 |
| Umur pool | 15 | ≥180 hari → 15; ≥90 → 13; ≥30 → 10; ≥7 → 6; ≥1 → 3; <1 hari → 1; tidak ada data → 0 |
| Mint / freeze authority | 25 | Keduanya dicabut → 25; satu dicabut → 15; keduanya hidup → 0; honeypot → 0 + verdict paksa Hindari; tidak ada data → 0 |
| Konsentrasi holder | 20 | Top-10 ≤10% supply → 20; ≤20% → 16; ≤30% → 12; ≤40% → 8; ≤50% → 4; >50% → 0; tidak ada data → 0 |
| Tekanan jual | 15 | Rasio jual/(beli+jual) 24j ≤50% → 15; ≤60% → 11; ≤70% → 7; ≤80% → 3; >80% → 0; kalau data transaksi tidak ada, pakai perubahan harga 24j |

### Aturan konservatif (default kalau data kurang)

- **Kalau data keamanan (mint/freeze authority) tidak tersedia → verdict
  maksimal "Hati-hati", tidak pernah "Aman"** (skor dibatasi 69). Faktor
  itu ditampilkan sebagai **"data tidak tersedia"**.
- Kalau datanya hanya parsial dari trending pools (tanpa data keamanan
  sama sekali) → sama, maksimal "Hati-hati".
- Kalau hampir tidak ada data sama sekali → "Hati-hati".
- Kalau token terdeteksi honeypot → selalu "Hindari", berapa pun skornya.

Prinsipnya: lebih baik terlalu hati-hati daripada memberi label "Aman"
pada token yang datanya tidak lengkap. Verdict yang salah lebih merusak
daripada verdict yang konservatif.

## Arsitektur

```
Browser ──► /api/check?mint=... ──► CoinGecko Pro API (key dari env)
 (React + Vite + TS + Tailwind, tanpa key di client)
                 │
                 ├── cache in-memory 60 detik per token
                 ├── rate-limit 30 req/menit per IP
                 └── 503 NO_API_KEY yang jelas kalau key belum diset

Browser ──► /v/<mint>  (shareable verdict, fetch ulang data live, tanpa login)
```

File penting:

- `api/check.ts` — serverless proxy (Vercel), satu-satunya tempat key dibaca.
- `src/lib/scoring.ts` — rumus skor + verdict (murni, tanpa LLM).
- `src/lib/fixtures.ts` — data contoh untuk mode dev (label jelas di UI).
- `src/lib/api.ts` — client: proxy dulu, fixture kalau proxy belum punya key.
- `src/components/VerdictCard.tsx` — kartu verdict + alasan per faktor.
- `src/components/TokenChecker.tsx` — input + validasi + tombol contoh.
- `src/pages/VerdictPage.tsx` — halaman `/v/:mint`.

## Keamanan kunci

- Kunci **hanya** di `process.env.COINGECKO_API_KEY` di server (Vercel env /
  `.env` lokal). `.env` di-gitignore; repo hanya berisi `.env.example`
  (tanpa key asli).
- Frontend tidak pernah memanggil CoinGecko langsung — hanya `/api/check`.
- Audit sebelum submit: `grep -r "CG-" --exclude-dir=node_modules .` harus
  kosong; `grep -ri "coingecko_api_key\s*=" .` juga harus kosong.

## Yang masih kurang (jujur)

- [ ] **Kunci API Analyst asli** — formulir akses API harus diisi sebelum
      13 Des 2026 06:59 WIB; kunci dikirim via email. Tanpa ini, verdict
      live tidak jalan (hanya trending + fixture).
- [ ] **Deploy live** (Vercel) + set `COINGECKO_API_KEY` di production.
- [ ] **Verifikasi live skema `top_holders` dan `pools` per token** — baru
      bisa setelah ada kunci (keduanya 401 saat smoke test).
- [ ] **Video demo ≤3 menit** + 2–4 screenshot/GIF untuk submit.
- [ ] **Uji 5 token** (SOL, meme likuid, token baru, token rug, alamat
      salah) + uji link verdict di tab bersih.
- [ ] **Submit di Superteam Earn** sebelum 16 Des 2026 06:59 WIB
      (15 Des 23:59 UTC), target kirim 15 Des siang WIB.
- [ ] (Opsional) wallet connect — "cek token di wallet kamu".

## Lisensi

MIT — bebas dipakai, dengan atribusi "Data by CoinGecko API" tetap
dipertahankan di mana pun data CoinGecko ditampilkan.
