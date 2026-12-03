import { randomUUID } from "node:crypto";
import { batchId, batchUuid } from "./reconciliation-batch-gate";
import { createBatchStore } from "./reconciliation-batch-store";
import { createProductionBatchExecution } from "./reconciliation-batch-production";
import { withLedgerlyMutationLock } from "./reconciliation-production-config";
import { shiftDay, validDay } from "./calendar-date";
import type { ExpandedRequest, ExpandedSnapshot } from "./reconciliation-expanded-plan";

const fail = (): never => { throw new Error("Reconciliation request blocked"); };
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;
const exact = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k));
const amount = (v: unknown): v is string => typeof v === "string" && /^-?\d{1,12}(?:\.\d{1,2})?$/.test(v);
export function productionStatementRequest(accountId: string, range: unknown): ExpandedRequest {
  if (!batchId(accountId) || !record(range) || !exact(range,["start","end"]) || typeof range.start !== "string" || typeof range.end !== "string" || !validDay(range.start) || !validDay(range.end) || range.start < "1970-01-04" || range.end > "2038-01-16" || range.start >= range.end || range.end >= shiftDay(new Date().toISOString().slice(0,10),-1)) return fail();
  return {accountId,range:{start:range.start,end:range.end},today:shiftDay(range.end,1),statementEndingBalance:"0",selectedJournalIds:[]};
}
type Options = Parameters<typeof createProductionBatchExecution>[0];
/** A single account and credential binding, cached by the route for at most five minutes of inactivity.
 * No browser-supplied owner, snapshot, date reference, credential or mutation body. */
export function createProductionBatchService(accountId: string, options: Options) {
  if (!batchId(accountId)) return fail();
  const core = createProductionBatchExecution(options), store = createBatchStore(options.store);
  let preview: {token:string;owner:string;request:ExpandedRequest;snapshot:ExpandedSnapshot;expires:number}|null = null;
  let pending: {token:string;owner:string;expires:number}|null = null;
  let busy = false;
  const enabled = () => process.env.DEMO !== "1" && options.enabled();
  return async (input: unknown) => {
    if (busy || !record(input) || input.accountId !== accountId || !enabled()) return fail();
    busy = true;
    try {
      if (input.action === "inspect" && exact(input,["action","accountId","range"])) {
        if (pending && pending.expires > Date.now()) return fail();
        preview = null; pending = null;
        const request = productionStatementRequest(accountId,input.range);
        const {owner,snapshot} = await core.collect(request);
        await store.list(owner,accountId); // never advertise a write review against an unprovisioned store
        const rows = snapshot.groups.flatMap(g => {
          if (!record(g) || !record(g.attributes) || !Array.isArray(g.attributes.transactions)) return fail();
          return g.attributes.transactions.map(r => {
            if (!record(r) || !batchId(r.transaction_journal_id) || typeof r.reconciled !== "boolean" || typeof r.description !== "string" || typeof r.amount !== "string" || typeof r.date !== "string" || typeof r.currency_code !== "string") return fail();
            return {groupId:g.id,journalId:r.transaction_journal_id,description:r.description,amount:r.amount,date:r.date,currency:r.currency_code,reconciled:r.reconciled,source:r.source_name,destination:r.destination_name};
          });
        });
        const token = randomUUID(); preview = {token,owner,request,snapshot,expires:Date.now()+300_000};
        return {status:"preview" as const,token,range:request.range,opening:snapshot.opening.amount,closing:snapshot.closing.amount,currency:snapshot.closing.currencyCode,rows,writeEnabled:enabled()};
      }
      const owner = await core.authenticate();
      if (input.action === "history" && exact(input,["action","accountId"])) {
        const all = await store.list(owner,accountId);
        return {status:"history" as const,operations:all.filter((op,i)=>i<50 || op.status!=="complete"),truncated:all.length>50};
      }
      if ((input.action === "recover" || input.action === "review-undo" || input.action === "review-remaining") && exact(input,["action","accountId","operationId"]) && batchUuid(input.operationId)) {
        const op = await store.read(owner,input.operationId);
        if (op.plan.accountId !== accountId) return fail();
        if (input.action === "recover") return {status:"recovery" as const,operationId:input.operationId,...await core.engine.recover(owner,input.operationId)};
        if (pending && pending.expires>Date.now()) return fail();
        if (input.action === "review-undo" && (await store.list(owner,accountId)).some(x=>x.originalApply===input.operationId)) return fail();
        const review=input.action === "review-remaining" ? await core.engine.reviewRemaining(owner,input.operationId) : await core.engine.reviewUndo(owner,input.operationId);
        pending={token:review.token,owner,expires:Date.now()+300_000}; preview=null;
        return {status:"review" as const,...review,writeEnabled:enabled()};
      }
      if (input.action === "review-apply" && exact(input,["action","accountId","previewToken","statementEndingBalance","selectedJournalIds"])) {
        const saved=preview; preview=null;
        if (!saved || saved.owner!==owner || saved.token!==input.previewToken || saved.expires<=Date.now() || (pending && pending.expires>Date.now()) || !amount(input.statementEndingBalance) || !Array.isArray(input.selectedJournalIds) || !input.selectedJournalIds.length || input.selectedJournalIds.length>100 || !input.selectedJournalIds.every(batchId) || new Set(input.selectedJournalIds).size!==input.selectedJournalIds.length) return fail();
        const review=await core.engine.reviewApply(owner,saved.snapshot,{...saved.request,statementEndingBalance:input.statementEndingBalance,selectedJournalIds:input.selectedJournalIds});
        pending={token:review.token,owner,expires:Date.now()+300_000};
        return {status:"review" as const,...review,writeEnabled:enabled()};
      }
      if (input.action === "cancel" && exact(input,["action","accountId","token"]) && batchUuid(input.token) && pending?.token===input.token && pending.owner===owner) {
        core.engine.cancel(owner,input.token); pending=null; return {status:"cancelled" as const};
      }
      if (input.action === "confirm" && exact(input,["action","accountId","token","confirmed"]) && batchUuid(input.token) && input.confirmed===true && pending?.token===input.token && pending.owner===owner && pending.expires>Date.now()) {
        const token=input.token; pending=null;
        // Consumes the route permission even if the cooperative lock cannot be obtained.
        return await withLedgerlyMutationLock(options.store.directory,()=>core.engine.confirm(owner,token));
      }
      return fail();
    } finally { busy=false; }
  };
}
