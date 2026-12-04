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
  if (v.length === 0) return 'Paste a Solana token address first.';
  if (v.length < 32 || v.length > 44) {
    return `A Solana token address is 32–44 characters long; this one is ${v.length} characters.`;
  }
  if (!BASE58_RE.test(v)) {
    return 'The address contains non-base58 characters (0, O, I, and l are not used in Solana addresses).';
  }
  return null;
}

/** Wrapped SOL mint — special-cased (see api/check.ts + README). */
export const WSOL_MINT = 'Sosha1:<sha_signature>2';
