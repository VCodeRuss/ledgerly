import { createHash } from "node:crypto";
import { currencyActionRoute, isManagedCurrencyCode } from "./currency-management-model";
import { validProxyQuery, validatedProxyBody } from "./proxy-input";
import type { Credentials } from "./session-crypto";

export function normalizedPath(parts: string[]): string[] | null {
  const path = parts[0] === "v1" ? parts.slice(1) : parts;
  if (!path.length || path.some(part => !part || part === "." || part === ".." || /[\\/%\x00-\x1f\x7f]/.test(part))) return null;
  return path;
}
// Reviewed browser operations only. The generated API inventory is not authorization policy.
// See docs/PROXY-ALLOWLIST.md and the pinned snapshot in tests/proxy-allowlist.test.ts.
export const reviewedProxyOperations = Object.freeze([
  "DELETE /v1/bills/{id}",
  "DELETE /v1/budgets/{id}",
  "DELETE /v1/budgets/{id}/limits/{id}",
  "DELETE /v1/categories/{id}",
  "DELETE /v1/currencies/{code}",
  "DELETE /v1/piggy-banks/{id}",
  "DELETE /v1/recurrences/{id}",
  "DELETE /v1/rule-groups/{id}",
  "DELETE /v1/rules/{id}",
  "DELETE /v1/tags/{id}",
  "DELETE /v1/transaction-links/{id}",
  "DELETE /v1/transactions/{id}",
  "GET /v1/accounts",
  "GET /v1/accounts/{id}",
  "GET /v1/accounts/{id}/transactions",
  "GET /v1/autocomplete/transactions",
  "GET /v1/bills",
  "GET /v1/bills/{id}",
  "GET /v1/bills/{id}/transactions",
  "GET /v1/budgets",
  "GET /v1/budgets/{id}",
  "GET /v1/budgets/{id}/limits",
  "GET /v1/budgets/{id}/limits/{id}",
  "GET /v1/categories",
  "GET /v1/currencies",
  "GET /v1/insight/expense/category",
  "GET /v1/insight/expense/no-category",
  "GET /v1/insight/expense/total",
  "GET /v1/insight/income/total",
  "GET /v1/link-types",
  "GET /v1/piggy-banks",
  "GET /v1/piggy-banks/{id}",
  "GET /v1/piggy-banks/{id}/events",
  "GET /v1/preferences/convert_to_primary",
  "GET /v1/recurrences",
  "GET /v1/recurrences/{id}",
  "GET /v1/rule-groups",
  "GET /v1/rule-groups/{id}",
  "GET /v1/rule-groups/{id}/rules",
  "GET /v1/rules",
  "GET /v1/rules/{id}",
  "GET /v1/rules/{id}/test",
  "GET /v1/search/accounts",
  "GET /v1/search/transactions",
  "GET /v1/summary/basic",
  "GET /v1/tags",
  "GET /v1/transaction-journals/{id}/links",
  "GET /v1/transaction-links/{id}",
  "GET /v1/transactions",
  "GET /v1/transactions/{id}",
  "GET /v1/transactions/{id}/piggy-bank-events",
  "POST /v1/accounts",
  "POST /v1/bills",
  "POST /v1/budgets",
  "POST /v1/budgets/{id}/limits",
  "POST /v1/categories",
  "POST /v1/currencies",
  "POST /v1/currencies/{code}/disable",
  "POST /v1/currencies/{code}/enable",
  "POST /v1/currencies/{code}/primary",
  "POST /v1/piggy-banks",
  "POST /v1/recurrences",
  "POST /v1/rule-groups",
  "POST /v1/rules",
  "POST /v1/rules/{id}/trigger",
  "POST /v1/tags",
  "POST /v1/transaction-links",
  "POST /v1/transactions",
  "PUT /v1/accounts/{id}",
  "PUT /v1/bills/{id}",
  "PUT /v1/budgets/{id}",
  "PUT /v1/budgets/{id}/limits/{id}",
  "PUT /v1/categories/{id}",
  "PUT /v1/currencies/{code}",
  "PUT /v1/piggy-banks/{id}",
  "PUT /v1/recurrences/{id}",
  "PUT /v1/rule-groups/{id}",
  "PUT /v1/rules/{id}",
  "PUT /v1/tags/{id}",
  "PUT /v1/transactions/{id}",
] as const);

const reviewedRoutes = reviewedProxyOperations.map(operation => {
  const [method, route] = operation.split(" ");
  return { method, segments: route.split("/").slice(2) };
});

export function allowedOperation(path: string[], method: string): boolean {
  return reviewedRoutes.some(route => route.method === method &&
    route.segments.length === path.length && route.segments.every((segment, i) => {
      if (segment === "{id}") return /^[0-9]+$/.test(path[i]);
      if (segment === "{code}") return isManagedCurrencyCode(path[i]);
      return segment === path[i];
    }));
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
  const incoming = new URL(request.url);
  if (!validProxyQuery(incoming, path, request.method)) return apiError("Invalid API query parameters.", 400);
  const query = incoming.searchParams.toString();
  const url = `${credentials.base}/api/v1/${path.map(encodeURIComponent).join("/")}${query ? `?${query}` : ""}`;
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
  if (request.method !== "GET") {
    const validated = validatedProxyBody(path, request.method, body);
    if (!validated.ok) return apiError("Invalid API request body.", 400);
    body = validated.body;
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
