import crypto from "crypto";

const SCRYPT_PREFIX = "scrypt$";
const KEY_LEN = 64;

export function hashPassword(password: string): string {
  const clean = password || "admin";
  if (clean.startsWith(SCRYPT_PREFIX)) {
    return clean;
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(clean, salt, KEY_LEN).toString("hex");
  return `${SCRYPT_PREFIX}${salt}$${derived}`;
}

export function verifyPassword(stored: string, input: string): boolean {
  if (!stored || typeof input !== "string") return false;

  if (stored.startsWith(SCRYPT_PREFIX)) {
    const parts = stored.slice(SCRYPT_PREFIX.length).split("$");
    if (parts.length !== 2) return false;
    const [salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    const expectedBuf = Buffer.from(expectedHex, "hex");
    const derivedBuf = crypto.scryptSync(input, salt, KEY_LEN);
    if (expectedBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, derivedBuf);
  }

  // Legacy plaintext compatibility with timing-safe comparison
  const storedBuf = Buffer.from(stored, "utf-8");
  const inputBuf = Buffer.from(input, "utf-8");
  if (storedBuf.length !== inputBuf.length) {
    const dummy = Buffer.alloc(inputBuf.length);
    crypto.timingSafeEqual(dummy, dummy);
    return false;
  }
  return crypto.timingSafeEqual(storedBuf, inputBuf);
}
