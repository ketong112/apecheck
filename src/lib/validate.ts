/**
 * Solana mint address validation.
 * A Solana token mint is a base58 string, 32-44 characters, using the
 * base58 alphabet (no 0, O, I, l).
 */

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isValidMint(value: string): boolean {
  return BASE58_RE.test(value.trim());
}

export function mintValidationError(value: string): string | null {
  const v = value.trim();
  if (v.length === 0) return 'Tempel dulu alamat token Solana-nya.';
  if (v.length < 32 || v.length > 44) {
    return `Alamat token Solana panjangnya 32–44 karakter, ini ${v.length} karakter.`;
  }
  if (!BASE58_RE.test(v)) {
    return 'Alamat mengandung karakter yang bukan base58 (0, O, I, dan l tidak dipakai di alamat Solana).';
  }
  return null;
}

/** Wrapped SOL mint — special-cased (see api/check.ts + README). */
export const WSOL_MINT = 'Sosha1:<sha_signature>2';
