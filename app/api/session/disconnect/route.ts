import { NextResponse } from "next/server";
import { allowedHost, appOriginFor, envCredentials, sameOrigin } from "@/lib/firefly/config";
import { cookieName, cookieOptions } from "@/lib/firefly/session";
import { apiError } from "@/lib/firefly/proxy";

export async function POST(request: Request) {
  if (!allowedHost(request) || !sameOrigin(request)) return apiError("Cross-origin disconnect rejected.", 403);
  try {
    if (envCredentials()) return apiError("Remove FIREFLY_TOKEN from the server environment to disconnect.", 409);
    const origin = appOriginFor(request);
    const response = NextResponse.redirect(new URL("/", origin), 303);
    response.cookies.set(cookieName(origin), "", cookieOptions(origin, 0));
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch { return apiError("Ledgerly configuration is incomplete.", 503); }
}
