import { createHash } from "node:crypto";
import operations from "./generated/operations.json";
import { currencyActionRoute, isManagedCurrencyCode } from "./currency-management-model";
import type { Credentials } from "./session-crypto";

export function normalizedPath(parts: string[]): string[] | null {
  const path = parts[0] === "v1" ? parts.slice(1) : parts;
  if (!path.length || path.some(part => !part || part === "." || part === ".." || /[\\/%\x00-\x1f\x7f]/.test(part))) return null;
  return path;
}
export function allowedOperation(path: string[], method: string): boolean {
  // Currency conversion was removed from v1.0. No exchange-rate routes are needed.
  if (path[0] === "exchange-rates") return false;
  if (path[0] === "preferences") return method === "GET" && path.length === 2 && path[1] === "convert_to_primary";
  // Phase 4A: narrowly expose reviewed currency state and definition operations.
  if (path[0] === "currencies" && ((method === "POST" && path.length === 1) ||
      ((method === "PUT" || method === "DELETE") && path.length === 2 && isManagedCurrencyCode(path[1])))) return true;
  if (method === "POST" && currencyActionRoute(path)) return true;
  // T3.4: only this reviewed read-only rule preview is added to the generated allowlist.
  if (method === "GET" && path.length === 3 && path[0] === "rules" && /^\d+$/.test(path[1]) && path[2] === "test") return true;
  return operations.some(operation => {
    if (operation.method !== method) return false;
    const segments = operation.path.split("/").slice(2);
    return segments.length === path.length && segments.every((segment, i) => /^\{[^}]+\}$/.test(segment) || segment === path[i]);
  });
}
const commonHeaders = {
  "Cache-Control": "no-store, private",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
};
export function apiError(message: string, status: number) {
  return Response.json({ message }, { status, headers: commonHeaders });
}
export function safeResponse(upstream: Response) {
  const type = upstream.headers.get("content-type") || "application/octet-stream";
  const safeType = /^(application\/(?:[\w.+-]+\+)?json|text\/csv|text\/plain|application\/octet-stream)(?:;|$)/i.test(type) ? type : "text/plain; charset=utf-8";
  const headers = new Headers({ ...commonHeaders, "Content-Type": safeType });
  if (/^text\/csv(?:;|$)/i.test(type)) headers.set("Content-Disposition", "attachment; filename=transactions.csv");
  return new Response(upstream.body, { status: upstream.status, headers });
}
type Snapshot = { expires: number; body: ArrayBuffer; contentType: string };
const cache = new Map<string, Snapshot>();
const inFlight = new Map<string, Promise<Snapshot>>();
const ttl = 3000;
// Only system metadata is cached. No transactions, balances or user information.
export async function fetchAbout(key: string, send: () => Promise<Response>): Promise<Response> {
  const hash = createHash("sha256").update(key).digest("hex");
  const existing = cache.get(hash);
  const asResponse = (snapshot: Snapshot) => new Response(snapshot.body.slice(0), { headers: { "Content-Type": snapshot.contentType } });
  if (existing && existing.expires > Date.now()) return asResponse(existing);
  cache.delete(hash);
  const pending = inFlight.get(hash);
  if (pending) {
    try { return asResponse(await pending); } catch { return send(); }
  }
  if (inFlight.size >= 32) return send();
  const job = (async () => {
    const response = await send();
    if (response.status !== 200 || !response.headers.get("content-type")?.includes("json")) throw new UncachedResponse(response);
    const snapshot = { expires: Date.now() + ttl, body: await response.arrayBuffer(), contentType: response.headers.get("content-type")! };
    if (snapshot.body.byteLength <= 65536) {
      if (cache.size >= 32) cache.delete(cache.keys().next().value!);
      cache.set(hash, snapshot);
    }
    return snapshot;
  })();
  inFlight.set(hash, job);
  try { return asResponse(await job); }
  catch (error) { if (error instanceof UncachedResponse) return error.response; throw error; }
  finally { inFlight.delete(hash); }
}
class UncachedResponse extends Error {
  constructor(public readonly response: Response) { super("Response not cached"); }
}
export async function forward(request: Request, path: string[], credentials: Credentials): Promise<Response> {
  const url = `${credentials.base}/api/v1/${path.map(encodeURIComponent).join("/")}${new URL(request.url).search}`;
  const headers = new Headers({ Authorization: `Bearer ${credentials.token}`, Accept: "application/json" });
  let body: ArrayBuffer | undefined;
  if (request.method !== "GET") {
    const type = request.headers.get("content-type");
    // Next.js can expose an empty body stream for a bodyless DELETE request.
    // Validate the media type only when actual payload bytes are present.
    const isJson = type?.split(";")[0].trim().toLowerCase() === "application/json";
    if (request.body) {
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        size += next.value.byteLength;
        if (size > 0 && !isJson) { await reader.cancel(); return apiError("Expected an application/json request.", 415); }
        if (size > 2 * 1024 * 1024) { await reader.cancel(); return apiError("Request is too large.", 413); }
        if (next.value.byteLength > 0) chunks.push(next.value);
      }
      if (size > 0) {
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        body = bytes.buffer;
        if (type) headers.set("Content-Type", type);
      }
    }
  }
  // Firefly III requires JSON Content-Type for these documented bodyless POSTs.
  // Keep the prior rule trigger fix and add only reviewed currency state routes.
  if (request.method === "POST" && body === undefined && (currencyActionRoute(path) ||
      (path.length === 3 && path[0] === "rules" && /^\d+$/.test(path[1]) && path[2] === "trigger"))) {
    headers.set("Content-Type", "application/json");
    body = new Uint8Array([123, 125]).buffer;
  }
  const send = () => fetch(url, { method: request.method, headers, body, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(15000) });
  try {
    const response = request.method === "GET" && path.join("/") === "about" && !new URL(request.url).search
      ? await fetchAbout(`${credentials.base}\0${credentials.token}`, send) : await send();
    if (response.status >= 300 && response.status < 400) return apiError("Unexpected redirect from Firefly III.", 502);
    return safeResponse(response);
  } catch { return apiError("Cannot reach Firefly III.", 502); }
}
