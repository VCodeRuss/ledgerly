import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { ConnectionError, resolveBase, validToken } from "./config";

export type Credentials = { base: string; token: string };
const TTL = 60 * 60 * 24 * 7;
export const sessionMaxAge = TTL;
const aad = Buffer.from("ledgerly-session-v1");
function key() {
  const secret = process.env.LEDGERLY_SESSION_SECRET || "";
  if (!/^[0-9a-f]{64}$/i.test(secret)) throw new ConnectionError("configuration");
  return Buffer.from(secret, "hex");
}
export function assertSessionConfigured() { key(); }
export function seal(credentials: Credentials, now = Date.now()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify({ ...credentials, exp: now + TTL * 1000 }), "utf8"), cipher.final()]);
  const result = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
  if (result.length > 3700) throw new ConnectionError("configuration");
  return result;
}
export function unseal(value: string, now = Date.now()): Credentials | null {
  const secret = key();
  if (value.length > 3700 || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const bytes = Buffer.from(value, "base64url");
    if (bytes.length < 29) return null;
    const decipher = createDecipheriv("aes-256-gcm", secret, bytes.subarray(0, 12));
    decipher.setAAD(aad);
    decipher.setAuthTag(bytes.subarray(12, 28));
    const payload = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8"));
    if (typeof payload.exp !== "number" || payload.exp <= now || typeof payload.base !== "string" || typeof payload.token !== "string" || !validToken(payload.token)) return null;
    if (resolveBase(payload.base) !== payload.base) return null;
    return { base: payload.base, token: payload.token };
  } catch { return null; }
}
