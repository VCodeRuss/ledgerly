import { randomUUID } from "node:crypto";
import { upstreamBase, validToken } from "./config";
import { batchId } from "./reconciliation-batch-gate";
import type { planMinimalReconciliationWireBody } from "./reconciliation-expanded-plan";

type Wire = Extract<ReturnType<typeof planMinimalReconciliationWireBody>, { status: "candidate" }>["body"];
const fail = (): never => { throw new Error("Reconciliation transport blocked"); };
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;
const exact = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k));

/** Defense in depth for the server-derived minimal wire. Not a planner or
 * an authorization mechanism. In particular, group membership and title
 * must already be verified against the authenticated reserved snapshot. */
export function validMinimalBatchWire(value: unknown): value is Wire {
  if (!record(value) || !Array.isArray(value.transactions) || value.transactions.length < 1 || value.transactions.length > 10 || value.apply_rules !== false || value.fire_webhooks !== false) return false;
  const split = value.transactions.length > 1;
  if (!exact(value, split ? ["group_title","apply_rules","fire_webhooks","transactions"] : ["apply_rules","fire_webhooks","transactions"])) return false;
  if (split && (typeof value.group_title !== "string" || !value.group_title.trim())) return false;
  const ids = new Set<string>();
  let direction: boolean | undefined;
  for (const row of value.transactions) {
    if (!record(row) || !batchId(row.transaction_journal_id) || ids.has(row.transaction_journal_id)) return false;
    ids.add(row.transaction_journal_id);
    if (exact(row,["transaction_journal_id"])) continue;
    if (!exact(row,["transaction_journal_id","reconciled"]) || typeof row.reconciled !== "boolean" || (direction !== undefined && direction !== row.reconciled)) return false;
    direction = row.reconciled;
  }
  return direction !== undefined;
}

/** Server-only adapter for the authenticated engine. The future production
 * route must supply its eligibility gate and current authenticated session.
 * Never accept a browser-supplied wire body, URL, token, or gate. */
export function createMinimalBatchTransport(options: {
  session: { base: string; token: string };
  enabled: () => boolean;
  transport?: typeof fetch;
}) {
  const { base, token } = options.session, { enabled, transport = fetch } = options;
  if (base !== upstreamBase() || !validToken(token) || typeof enabled !== "function") return fail();
  let busy = false;
  return async (owner: string, groupId: string, body: Wire): Promise<void> => {
    if (busy || process.env.DEMO === "1" || !enabled() || base !== upstreamBase() || !/^[a-f0-9]{64}$/.test(owner) || !batchId(groupId) || !validMinimalBatchWire(body)) return fail();
    const payload = JSON.stringify(body);
    if (Buffer.byteLength(payload) > 16 * 1024) return fail();
    busy = true;
    try {
      const response = await transport(`${base}/api/v1/transactions/${groupId}`, { method: "PUT", headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json", "X-Trace-Id": randomUUID() }, body: payload, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(15_000) });
      // Never return upstream bodies, follow redirects, or retry. Even HTTP 200
      // needs the engine's independent full readback and durable observation.
      if (response.body) await response.body.cancel();
      if (response.status !== 200) return fail();
    } catch { return fail(); } finally { busy = false; }
  };
}
