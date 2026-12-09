import { NextResponse } from "next/server";
import { allowedHost, appOriginFor, ConnectionError, envCredentials, resolveBase, sameOrigin, validToken } from "@/lib/firefly/config";
import { assertSessionConfigured, seal } from "@/lib/firefly/session-crypto";
import { cookieName, cookieOptions } from "@/lib/firefly/session";
import { validateConnection } from "@/lib/firefly/connection";
import { apiError } from "@/lib/firefly/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function back(origin: string, error?: string) {
  const url = new URL("/", origin);
  if (error) { url.searchParams.set("error", error); url.searchParams.set("change", "1"); }
  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
export async function POST(request: Request) {
  if (!allowedHost(request) || !sameOrigin(request)) return apiError("Cross-origin connection rejected.", 403);
  const origin = appOriginFor(request);
  try {
    if (process.env.DEMO === "1" || envCredentials()) return apiError("Connection is managed by the server configuration.", 409);
    assertSessionConfigured();
    if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return apiError("Invalid form encoding.", 415);
    // Small native form only; never serialize or log the submitted token.
    const reader = request.body?.getReader();
    if (!reader) return back(origin, "invalid_token");
    let size = 0;
    let raw = "";
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 12000) { await reader.cancel(); return apiError("Form too large.", 413); }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
    const form = new URLSearchParams(raw);
    const base = resolveBase(form.get("url") || "");
    const token = (form.get("token") || "").trim();
    if (!validToken(token)) return back(origin, "invalid_token");
    await validateConnection({ base, token });
    const response = back(origin);
    response.cookies.set(cookieName(origin), seal({ base, token }), cookieOptions(origin));
    return response;
  } catch (error) { return back(origin, error instanceof ConnectionError ? error.code : "server_error"); }
}
