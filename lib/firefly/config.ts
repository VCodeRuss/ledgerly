export { TESTED_VERSION } from "./version";
import { connectionErrorMessages as errorMessages } from "../ui/error-messages";
export { errorMessages };
export type ErrorCode = keyof typeof errorMessages;
export class ConnectionError extends Error {
  constructor(public readonly code: ErrorCode) { super(errorMessages[code]); }
}

export function normalizeBase(value: string): string {
  try {
    if (value.length > 1024 || /[\\\s]/.test(value.trim())) throw new Error();
    const url = new URL(value.trim());
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error();
    if (/%|\/\//.test(url.pathname)) throw new Error();
    const path = url.pathname.replace(/\/+$/, "");
    if (/\/api(?:\/v1)?$/i.test(path)) throw new Error();
    return url.origin + path;
  } catch { throw new ConnectionError("invalid_url"); }
}
export function upstreamBase(): string {
  try { return normalizeBase(process.env.FIREFLY_URL || "http://localhost:8080"); }
  catch { throw new ConnectionError("configuration"); }
}
export function publicBase(): string {
  try { return normalizeBase(process.env.FIREFLY_PUBLIC_URL || (upstreamBase() === "http://firefly:8080" ? "http://localhost:8080" : upstreamBase())); }
  catch { throw new ConnectionError("configuration"); }
}
export function resolveBase(input: string): string {
  const requested = normalizeBase(input);
  const upstream = upstreamBase();
  if (requested !== upstream && requested !== publicBase()) throw new ConnectionError("untrusted_url");
  return upstream;
}
/**
 * Multi-origin modification: LEDGERLY_ORIGIN may list several comma-separated
 * origins (for example an internal and an external https address). Every listed
 * origin is treated as the app's own: any of its hosts is accepted, and each
 * cross-origin check compares the browser's Origin header against the origin
 * that matches the request's Host, so the CSRF protection stays per host.
 */
function originList(): string[] {
  return (process.env.LEDGERLY_ORIGIN || "http://localhost:3000").split(",").map((value) => {
    try {
      const url = new URL(value.trim());
      if (url.pathname !== "/" || url.search || url.hash || url.username || url.password) throw new Error();
      if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) throw new Error();
      return url.origin;
    } catch { throw new ConnectionError("configuration"); }
  });
}
export function allOriginsHttps(): boolean {
  return originList().every((origin) => origin.startsWith("https:"));
}
export function appOriginFor(request: Request): string {
  const host = request.headers.get("host")?.toLowerCase();
  const origin = originList().find((value) => new URL(value).host.toLowerCase() === host);
  if (!origin) throw new ConnectionError("configuration");
  return origin;
}
export function allowedHost(request: Request): boolean {
  try { appOriginFor(request); return true; }
  catch { return false; }
}
export function sameOrigin(request: Request): boolean {
  try {
    return request.headers.get("origin") === appOriginFor(request) && request.headers.get("sec-fetch-site") !== "cross-site";
  } catch { return false; }
}
export function validToken(token: string): boolean {
  return token.length > 0 && token.length <= 3000 && /^[\x21-\x7e]+$/.test(token);
}
export function envCredentials() {
  if (!process.env.FIREFLY_TOKEN) return null;
  if (!validToken(process.env.FIREFLY_TOKEN)) throw new ConnectionError("configuration");
  return { base: upstreamBase(), token: process.env.FIREFLY_TOKEN };
}

/** Browser link only: never fetch this address or forward credentials to it. */
export function dataImporterUrl(value = process.env.DATA_IMPORTER_URL): string | null {
  if (!value || value.length > 1024 || !/^https?:\/\/[^/]/i.test(value.trim()) || /[\\\s?#]/.test(value.trim())) return null;
  try {
    const url = new URL(value.trim());
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
    return url.href;
  } catch { return null; }
}
