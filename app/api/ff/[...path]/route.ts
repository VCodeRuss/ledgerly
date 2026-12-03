import { getResponse } from "msw";
import { demoOrigin, handlers } from "@/mocks/handlers";
import { credentials } from "@/lib/firefly/session";
import { allowedHost, sameOrigin } from "@/lib/firefly/config";
import { allowedOperation, apiError, forward, normalizedPath, safeResponse } from "@/lib/firefly/proxy";

import { validProxyQuery } from "@/lib/firefly/proxy-input";

import { productionBatchConfig, productionBatchRequested, withLedgerlyMutationLock } from "@/lib/firefly/reconciliation-production-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path: string[] }> };

async function handle(request: Request, context: Context) {
  if (!allowedHost(request)) return apiError("Unrecognized Ledgerly host.", 403);
  const path = normalizedPath((await context.params).path);
  if (!path) return apiError("Invalid API path.", 400);
  if (request.method !== "GET" && !sameOrigin(request)) return apiError("Cross-origin write rejected.", 403);
  if (process.env.DEMO === "1") {
    if (request.method !== "GET") return apiError("Demo mode is read-only.", 405);
    if (!allowedOperation(path, request.method)) return apiError("API operation is not exposed by Ledgerly.", 404);
    const incoming = new URL(request.url);
    if (!validProxyQuery(incoming, path, request.method)) return apiError("Invalid API query parameters.", 400);
    const query = incoming.searchParams.toString();
    const url = `${demoOrigin}/${path.map(encodeURIComponent).join("/")}${query ? `?${query}` : ""}`;
    const response = await getResponse(handlers, new Request(url));
    return response ? safeResponse(response) : apiError("Demo endpoint not found.", 404);
  }
  let session;
  try { session = await credentials(); }
  catch { return apiError("Ledgerly session configuration is incomplete.", 503); }
  if (!session) return apiError("Connect to Firefly III first.", 401);
  if (!allowedOperation(path, request.method)) return apiError("API operation is not exposed by Ledgerly.", 404);
  if (request.method !== "GET" && productionBatchRequested()) {
    try {
      const config = productionBatchConfig(), authenticated = session;
      if (authenticated.base !== config.base) return apiError("Invalid connection.",403);
      return await withLedgerlyMutationLock(config.store.directory,()=>forward(request,path,authenticated));
    } catch { return apiError("Another financial operation is active or reconciliation storage is unavailable.",409); }
  }
  return forward(request, path, session);
}
export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const DELETE = handle;
