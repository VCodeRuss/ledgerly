import { createHmac } from "node:crypto";
import { cookies, headers } from "next/headers";
import { appOriginFor, envCredentials } from "./config";
import { unseal, sessionMaxAge } from "./session-crypto";

export function cookieName(origin: string) { return origin.startsWith("https:") ? "__Host-ledgerly_session" : "ledgerly_session"; }
export function cookieOptions(origin: string, maxAge = sessionMaxAge) {
  return { httpOnly: true, sameSite: "strict" as const, secure: origin.startsWith("https:"), path: "/", maxAge };
}
export async function credentials() {
  const origin = appOriginFor({ headers: await headers() });
  const env = envCredentials();
  if (env) return env;
  const value = (await cookies()).get(cookieName(origin))?.value;
  return value ? unseal(value) : null;
}

/** Opaque browser storage namespace. Never expose credentials or a raw token hash. */
export async function transactionFilterScope(): Promise<string | null> {
  const secret=process.env.LEDGERLY_SESSION_SECRET;
  if (!secret || !/^[0-9a-f]{64}$/i.test(secret)) return null;
  const current=await credentials();
  if (!current) return null;
  return createHmac("sha256",Buffer.from(secret,"hex")).update(JSON.stringify(["transaction-filters-v1",current.base,current.token])).digest("hex");
}
