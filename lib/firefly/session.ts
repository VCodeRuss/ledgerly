import { cookies } from "next/headers";
import { appOrigin, envCredentials } from "./config";
import { unseal, sessionMaxAge } from "./session-crypto";

export function cookieName() { return appOrigin().startsWith("https:") ? "__Host-ledgerly_session" : "ledgerly_session"; }
export function cookieOptions(maxAge = sessionMaxAge) {
  return { httpOnly: true, sameSite: "strict" as const, secure: appOrigin().startsWith("https:"), path: "/", maxAge };
}
export async function credentials() {
  const env = envCredentials();
  if (env) return env;
  const value = (await cookies()).get(cookieName())?.value;
  return value ? unseal(value) : null;
}
