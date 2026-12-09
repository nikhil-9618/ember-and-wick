import { timingSafeEqual } from "./crypto";

/**
 * Time-based one-time passwords, exactly as an authenticator app computes them
 * (RFC 6238: HMAC-SHA1, 30-second step, 6 digits).
 *
 * The secret is 20 random bytes written in base32, the form every app accepts as
 * "enter this key manually" and the form an `otpauth://` URI carries. Only Web
 * Crypto is used, so the same code runs on Node and on Workers.
 */

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;
/** One step either side, so a clock that is a few seconds out still works. */
export const TOTP_WINDOW = 1;
export const TOTP_SECRET_BYTES = 20;
export const RECOVERY_CODE_COUNT = 8;

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(input: string): Uint8Array {
  const clean = input.toUpperCase().replace(/[\s=-]/g, "");
  if (!clean) throw new Error("An empty base32 value cannot be decoded.");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error(`Invalid base32 character: ${char}`);
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
      value &= (1 << bits) - 1;
    }
  }
  return new Uint8Array(bytes);
}

/** A fresh shared secret for one account, in the form an authenticator app takes. */
export function generateTotpSecret(): string {
  const bytes = new Uint8Array(TOTP_SECRET_BYTES);
  crypto.getRandomValues(bytes);
  return base32Encode(bytes);
}

/** The 30-second counter that `atMs` falls in, as RFC 6238 defines it. */
export function totpCounter(atMs: number = Date.now()): number {
  return Math.floor(atMs / 1000 / TOTP_STEP_SECONDS);
}

async function hmacSha1(key: Uint8Array, message: Uint8Array): Promise<Uint8Array> {
  const imported = await crypto.subtle.importKey(
    "raw",
    key as unknown as BufferSource,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", imported, message as unknown as BufferSource);
  return new Uint8Array(signature);
}

/** The 6-digit code for one secret at one moment. */
export async function totpAt(secret: string, atMs: number = Date.now()): Promise<string> {
  const counter = totpCounter(atMs);
  const message = new Uint8Array(8);
  let remaining = counter;
  for (let index = 7; index >= 0; index -= 1) {
    message[index] = remaining & 0xff;
    remaining = Math.floor(remaining / 256);
  }
  const digest = await hmacSha1(base32Decode(secret), message);
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    (digest[offset + 1]! << 16) |
    (digest[offset + 2]! << 8) |
    digest[offset + 3]!;
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

export function normaliseTotpCode(code: string): string {
  return code.replace(/\s/g, "");
}

/**
 * True when `code` is the code for the current step. The comparison runs in
 * constant time, and the window covers a phone clock that is one step out.
 */
export async function verifyTotpCode(
  secret: string,
  code: string,
  atMs: number = Date.now(),
  window: number = TOTP_WINDOW,
): Promise<boolean> {
  const submitted = normaliseTotpCode(code);
  if (!new RegExp(`^[0-9]{${TOTP_DIGITS}}$`).test(submitted)) return false;
  for (let drift = -window; drift <= window; drift += 1) {
    const expected = await totpAt(secret, atMs + drift * TOTP_STEP_SECONDS * 1000);
    if (timingSafeEqual(expected, submitted)) return true;
  }
  return false;
}

/** The URI an authenticator app scans; the same secret is also typed by hand. */
export function otpauthUri(input: { secret: string; account: string; issuer: string }): string {
  const label = `${encodeURIComponent(input.issuer)}:${encodeURIComponent(input.account)}`;
  const params = new URLSearchParams({
    secret: input.secret,
    issuer: input.issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/**
 * Single-use codes for a lost phone. Each is 50 random bits in a form a person
 * can read aloud; the caller stores only a hash of each one.
 */
export function generateRecoveryCodes(count: number = RECOVERY_CODE_COUNT): string[] {
  const codes = new Set<string>();
  while (codes.size < count) {
    const bytes = new Uint8Array(7);
    crypto.getRandomValues(bytes);
    const raw = base32Encode(bytes).slice(0, 10);
    codes.add(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return [...codes];
}

/** Drops dashes, spaces and case so a typed recovery code still matches. */
export function normaliseRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}
