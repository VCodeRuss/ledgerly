import { createHash, randomUUID } from "node:crypto";
import { batchId, batchTestScope } from "./reconciliation-batch-gate";
import { upstreamBase, validToken } from "./config";
import { validDay } from "./calendar-date";
import type { GeometryCandidate } from "./reconciliation-expanded-plan";

// M3.5d.1: deliberately not imported by a route or runner. The future isolated
// harness must provision new fixtures, check Docker ownership immediately before
// each PUT, and obtain explicit owner approval of the exact reviewed manifest.
// This adapter is a second scope boundary, not a replacement for the engine's
// authenticated reservations, complete readback, or external-writer exclusion.
export type DisposablePair = { apply: GeometryCandidate; undo: GeometryCandidate };
const fail = (): never => { throw new Error("Disposable reconciliation write blocked"); };
function canonical(v: unknown): unknown {
  if (v === null || typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) return v;
  if (Array.isArray(v)) return Array.from(v, canonical);
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(Object.entries(v).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,x]) => [k,canonical(x)]));
  return fail();
}
const encode = (v: unknown) => JSON.stringify(canonical(v));
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;
const keys = (v: unknown, expected: string[]): boolean => record(v) && Object.keys(v).length === expected.length && expected.every(k=>Object.hasOwn(v,k));
const exact = (a: unknown,b: unknown) => encode(a) === encode(b);
const scopeManifest = (scope: NonNullable<ReturnType<typeof batchTestScope>>) => ({accountId:scope.accountId,userId:scope.userId,userGroupId:scope.userGroupId,prefix:scope.prefix,groups:scope.groups,endpoints:scope.endpoints,range:scope.range,storeId:scope.store.storeId});
export function disposableWriteManifestDigest(scope: NonNullable<ReturnType<typeof batchTestScope>>, pairs: readonly DisposablePair[]) {
  return createHash("sha256").update(encode({kind:"ledgerly-m35-disposable-write-v1",scope:scopeManifest(scope),pairs})).digest("hex");
}
export function createDisposableBatchWriter(options: {
  env: Record<string,string|undefined>;
  session: {base:string;token:string};
  pairs: readonly DisposablePair[];
  approvedDigest: string;
  // The future harness supplies an independent Docker/fixture ownership guard.
  guard: () => Promise<void>;
  // No default live fetch; explicit trusted harness injection required.
  transport: typeof fetch;
}) {
  const {env,session,guard,transport,approvedDigest}=options;
  const scope=batchTestScope(env,session.base);
  if (!scope || env.LEDGERLY_BATCH_LIVE_WRITE !== "1" || session.base !== upstreamBase() || !validToken(session.token) || scope.groups.length !== 2 || scope.endpoints.length !== 2 || !/^[a-f0-9]{64}$/.test(approvedDigest) || typeof guard !== "function" || typeof transport !== "function") return fail();
  const base=session.base, token=session.token, pairs=structuredClone(options.pairs);
  if (!Array.isArray(pairs) || pairs.length !== 2 || disposableWriteManifestDigest(scope,pairs) !== approvedDigest) return fail();
  const journalInventory=new Set<string>();
  let currencyId: string | undefined;
  for (let i=0;i<pairs.length;i++) {
    const pair=pairs[i];
    if (!keys(pair,["apply","undo"])) return fail();
    const a=pair.apply, u=pair.undo;
    if (!keys(a,["status","groupId","journalIds","body"]) || !keys(u,["status","groupId","journalIds","body"]) || a.status!=="candidate" || u.status!=="candidate" || a.groupId!==scope.groups[i] || u.groupId!==a.groupId || !Array.isArray(a.journalIds) || a.journalIds.length!==1 || !batchId(a.journalIds[0]) || !exact(a.journalIds,u.journalIds)) return fail();
    if (!keys(a.body,["group_title","apply_rules","fire_webhooks","transactions"]) || typeof a.body.group_title!=="string" || !a.body.group_title.startsWith(scope.prefix) || a.body.group_title.length<=scope.prefix.length || a.body.apply_rules!==false || a.body.fire_webhooks!==false || !Array.isArray(a.body.transactions) || a.body.transactions.length!==2) return fail();
    let selected=0;
    for (const [order,s] of a.body.transactions.entries()) {
      if (!keys(s,["transaction_journal_id","type","date","amount","description","order","currency_id","source_id","destination_id","notes","reconciled"]) || !batchId(s.transaction_journal_id) || journalInventory.has(s.transaction_journal_id) || s.type!=="transfer" || s.order!==order || !batchId(s.currency_id) || !batchId(s.source_id) || !batchId(s.destination_id) || s.source_id===s.destination_id || !scope.endpoints.includes(s.source_id) || !scope.endpoints.includes(s.destination_id) || s.destination_id!==scope.accountId || typeof s.date!=="string" || !validDay(s.date.slice(0,10)) || s.date.slice(0,10)<scope.range.start || s.date.slice(0,10)>scope.range.end || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(s.date) || !Number.isFinite(Date.parse(s.date)) || typeof s.amount!=="string" || !/^\d{1,12}(?:\.\d{1,2}0{0,10})?$/.test(s.amount) || !/[1-9]/.test(s.amount) || typeof s.description!=="string" || !s.description.startsWith(scope.prefix) || s.description.length<=scope.prefix.length || s.notes!==null || typeof s.reconciled!=="boolean") return fail();
      if (currencyId !== undefined && s.currency_id !== currencyId) return fail();
      currencyId=s.currency_id;
      journalInventory.add(s.transaction_journal_id);
      if (s.transaction_journal_id===a.journalIds[0]) { if (s.reconciled!==true) return fail(); selected++; }
      else if (s.reconciled!==false) return fail();
    }
    if(selected!==1) return fail();
    const expectedUndo=structuredClone(a);
    for(const s of expectedUndo.body.transactions!) if(s.transaction_journal_id===a.journalIds[0]) s.reconciled=false;
    if(!exact(expectedUndo,u)) return fail();
  }
  // Single ordered apply/undo sequence, no in-process retry even on transport
  // failure. Engine persists reservations before invoking this adapter. A new
  // process MUST consult its existing store; this cursor alone is not durable.
  const ordered=[...pairs.map(p=>p.apply),...pairs.map(p=>p.undo)];
  let cursor=0,busy=false,halted=false;
  return async (candidate: GeometryCandidate): Promise<void> => {
    if (busy || halted || cursor>=ordered.length || !exact(candidate,ordered[cursor])) return fail();
    busy=true;
    try {
      if (env.LEDGERLY_BATCH_LIVE_WRITE!=="1" || !exact(batchTestScope(env,base),scope) || upstreamBase()!==base || disposableWriteManifestDigest(scope,pairs)!==approvedDigest) return fail();
      await guard();
      if (env.LEDGERLY_BATCH_LIVE_WRITE!=="1" || !exact(batchTestScope(env,base),scope) || upstreamBase()!==base) return fail();
      const approved=ordered[cursor++];
      const payload=encode(approved.body);
      if(Buffer.byteLength(payload)>16*1024) return fail();
      const response=await transport(`${base}/api/v1/transactions/${approved.groupId}`,{method:"PUT",headers:{Authorization:`Bearer ${token}`,Accept:"application/json","Content-Type":"application/json","X-Trace-Id":randomUUID()},body:payload,cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(15_000)});
      // A 200 is not financial verification. The executor performs independent
      // GET readback. Do not parse/return remote error bodies or follow redirects.
      if(response.body) await response.body.cancel();
      if(response.status!==200) return fail();
    } catch { halted=true; return fail(); } finally { busy=false; }
  };
}
