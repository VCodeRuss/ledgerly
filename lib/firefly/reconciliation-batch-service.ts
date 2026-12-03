import { createHmac, randomUUID } from "node:crypto";
import { batchId, batchUuid, type BatchTestScope } from "./reconciliation-batch-gate";
import { createBatchExecution } from "./reconciliation-batch-execution";
import type { ExpandedRequest, ExpandedSnapshot, GeometryCandidate } from "./reconciliation-expanded-plan";

type Read = (request: ExpandedRequest) => Promise<{ owner: string; snapshot: ExpandedSnapshot }>;
const fail = (): never => { throw new Error("Reconciliation request blocked"); };
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;
const exact = (v: Record<string, unknown>, fields: string[]) => Object.keys(v).length === fields.length && fields.every(k => Object.hasOwn(v,k));
const sameIds = (a: string[], b: string[]) => a.length === b.length && new Set(a).size === a.length && a.every(x => b.includes(x));
export function batchOwner(scope: BatchTestScope, session: { base: string; token: string }) {
  return createHmac("sha256", Buffer.from(scope.sessionSecret,"hex")).update(JSON.stringify(["ledgerly-batch-owner-v1", session.base, session.token, scope.userId, scope.userGroupId])).digest("hex");
}
export function scopedBatchSnapshot(scope: BatchTestScope, s: ExpandedSnapshot) {
  if (s.complete !== true || s.accountId !== scope.accountId || s.userId !== scope.userId || s.userGroupId !== scope.userGroupId || s.range.start !== scope.range.start || s.range.end !== scope.range.end || s.today !== scope.today || !sameIds(s.endpoints.map(e=>e.id),scope.endpoints) || !s.endpoints.every(e=>typeof e.attributes.name === "string" && e.attributes.name.startsWith(scope.prefix))) return false;
  const ids: string[] = [];
  for (const g of s.groups) {
    if (!record(g) || !batchId(g.id) || !record(g.attributes) || g.attributes.user !== scope.userId || g.attributes.user_group !== scope.userGroupId || !Array.isArray(g.attributes.transactions) || !g.attributes.transactions.length) return false;
    if (g.attributes.group_title !== null && (typeof g.attributes.group_title !== "string" || !g.attributes.group_title.startsWith(scope.prefix))) return false;
    if (!g.attributes.transactions.every(r=>record(r) && r.user === scope.userId && typeof r.description === "string" && r.description.startsWith(scope.prefix))) return false;
    ids.push(g.id);
  }
  return sameIds(ids,scope.groups);
}
export function createBatchService(scope: BatchTestScope, owner: string, collect: Read, send: (candidate: GeometryCandidate)=>Promise<void>, writeEnabled: boolean) {
  const verify = async (request: ExpandedRequest) => {
    const result = await collect(request);
    if (result.owner !== owner || !scopedBatchSnapshot(scope,result.snapshot)) return fail();
    return result.snapshot;
  };
  const engine = createBatchExecution(scope.store, {
    read: async (o,r) => o === owner ? verify(r) : fail(),
    send: async (o,c) => { if (!writeEnabled || o !== owner || !scope.groups.includes(c.groupId)) return fail(); await send(c); },
  });
  let preview: { token: string; snapshot: ExpandedSnapshot; expires: number } | null = null;
  let busy = false;
  const request = (ending: string, selected: string[]): ExpandedRequest => ({ accountId: scope.accountId, range: scope.range, today: scope.today, statementEndingBalance: ending, selectedJournalIds: selected });
  return async (input: unknown) => {
    if (!record(input) || input.accountId !== scope.accountId || busy) return fail();
    busy = true;
    try {
      if (input.action === "inspect" && exact(input,["action","accountId"])) {
        preview = null;
        const snapshot = await verify(request("0",[]));
        const rows = snapshot.groups.flatMap(g => {
          if (!record(g) || !record(g.attributes) || !Array.isArray(g.attributes.transactions)) return fail();
          return g.attributes.transactions.map(r => {
            if (!record(r) || !batchId(r.transaction_journal_id) || typeof r.reconciled !== "boolean" || typeof r.description !== "string" || typeof r.amount !== "string" || typeof r.date !== "string" || typeof r.currency_code !== "string") return fail();
            return { groupId: g.id, journalId: r.transaction_journal_id, description: r.description, amount: r.amount, date: r.date, currency: r.currency_code, reconciled: r.reconciled, source: r.source_name, destination: r.destination_name };
          });
        });
        const token = randomUUID(); preview = { token, snapshot, expires: Date.now()+300_000 };
        return { status: "preview" as const, token, range: scope.range, opening: snapshot.opening.amount, closing: snapshot.closing.amount, currency: snapshot.closing.currencyCode, rows, writeEnabled };
      }
      if (input.action === "review-apply" && exact(input,["action","accountId","previewToken","statementEndingBalance","selectedJournalIds"])) {
        const saved = preview; preview = null;
        if (!saved || saved.token !== input.previewToken || saved.expires <= Date.now() || typeof input.statementEndingBalance !== "string" || !/^-?\d{1,12}(?:\.\d{1,2})?$/.test(input.statementEndingBalance) || !Array.isArray(input.selectedJournalIds) || !input.selectedJournalIds.length || input.selectedJournalIds.length > 100 || !input.selectedJournalIds.every(batchId) || new Set(input.selectedJournalIds).size !== input.selectedJournalIds.length) return fail();
        return { status: "review" as const, ...await engine.reviewApply(owner,saved.snapshot,request(input.statementEndingBalance,input.selectedJournalIds)), writeEnabled };
      }
      if (input.action === "review-undo" && exact(input,["action","accountId","operationId"]) && batchUuid(input.operationId)) return { status: "review" as const, ...await engine.reviewUndo(owner,input.operationId), writeEnabled };
      if (input.action === "cancel" && exact(input,["action","accountId","token"]) && batchUuid(input.token)) { engine.cancel(owner,input.token); return { status: "cancelled" as const }; }
      if (input.action === "confirm" && exact(input,["action","accountId","token","confirmed"]) && batchUuid(input.token) && input.confirmed === true) {
        if (!writeEnabled) return { status: "not-enabled" as const }; // no reservation or transport
        return await engine.confirm(owner,input.token);
      }
      if (input.action === "recover" && exact(input,["action","accountId","operationId"]) && batchUuid(input.operationId)) return { status: "recovery" as const, ...await engine.recover(owner,input.operationId) };
      return fail();
    } finally { busy = false; }
  };
}
