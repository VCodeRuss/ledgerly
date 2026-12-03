import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, readFile, writeFile, readdir, truncate } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "vitest";
import fixture from "./fixtures/reconciliation-flag-group.json";
import { upstreamBase } from "../lib/firefly/config";
import { createProductionBatchExecution } from "../lib/firefly/reconciliation-batch-production";
import { createMinimalBatchTransport, validMinimalBatchWire } from "../lib/firefly/reconciliation-batch-transport";
import { createProductionBatchService, productionStatementRequest } from "../lib/firefly/reconciliation-production-service";
import { withLedgerlyMutationLock } from "../lib/firefly/reconciliation-production-config";
import { provisionBatchStore } from "../lib/firefly/reconciliation-batch-store";

const base = upstreamBase(), ownerSecret = "a".repeat(64), owner = "b".repeat(64);
const request = { accountId: "22", range: { start: "2025-06-01", end: "2025-06-30" }, today: "2025-07-01", statementEndingBalance: "125.00", selectedJournalIds: ["11"] };
const wire = (reconciled: boolean) => ({ group_title: fixture.attributes.group_title, apply_rules: false, fire_webhooks: false, transactions: [{ transaction_journal_id: "11", reconciled }, { transaction_journal_id: "12" }] });
const page = (data: unknown[], total = data.length) => ({ data, meta: { pagination: { total, count: total, per_page: 50, current_page: 1, total_pages: 1 } } });
async function setup(fn: (h: Awaited<ReturnType<typeof harness>>) => Promise<void>, maxEvidenceBytes?: number) {
  const directory = await mkdtemp(join(tmpdir(), "ledgerly-production-core-"));
  try { const evidence=join(directory,"evidence"), checkpointDirectory=join(directory,"checkpoint"); await mkdir(evidence); await mkdir(checkpointDirectory); await fn(await harness(evidence,checkpointDirectory,maxEvidenceBytes)); } finally { await rm(directory, { recursive: true, force: true }); }
}
async function harness(directory: string, checkpointDirectory: string, maxEvidenceBytes?: number) {
  const store = { directory, checkpointDirectory, maxEvidenceBytes, secret: "c".repeat(64), storeId: "11111111-1111-4111-8111-111111111111" };
  await provisionBatchStore(store);
  const group = structuredClone(fixture); group.attributes.transactions[1].reconciled = true;
  const writes: unknown[] = [], state = { enabled: true, reject: false, user: "1" };
  const makeOptions = (token: string) => {
    const transport: typeof fetch = async (input, options) => {
      const u = new URL(String(input)), path = u.pathname.slice(new URL(base).pathname.replace(/\/$/, "").length + "/api/v1/".length), day = u.searchParams.get("date");
      assert.equal(u.origin, new URL(base).origin); assert.equal(options?.redirect, "manual"); assert.equal(options?.cache, "no-store"); assert.equal(new Headers(options?.headers).get("authorization"), `Bearer ${token}`);
      if (options?.method === "PUT") {
        assert.equal(path, "transactions/31"); assert.equal(u.search, "");
        const body = JSON.parse(String(options.body)); assert.equal(validMinimalBatchWire(body), true); writes.push(body);
        // A durable reservation for this exact group must already exist.
        const events = (await readFile(join(directory,"operations-a.jsonl"),"utf8")).trim().split("\n").map(l => JSON.parse(l).event);
        assert.deepEqual(await readFile(join(checkpointDirectory,"operations-checkpoint.jsonl")),await readFile(join(directory,"operations-a.jsonl")));
        assert.equal(events.at(-1).kind,"reserve"); assert.equal(events.at(-1).groupId,"31");
        if (state.reject) return Response.json({ error: "private synthetic response" }, { status: 422 });
        for (const row of body.transactions) if (typeof row.reconciled === "boolean") group.attributes.transactions.find(x => x.transaction_journal_id === row.transaction_journal_id)!.reconciled = row.reconciled;
        group.attributes.updated_at = "2025-06-16T12:00:00+08:00";
        return Response.json({});
      }
      assert.equal(options?.method,"GET");
      const g = { type: "transactions", ...structuredClone(group) };
      if (path === "about") return Response.json({ data: { version: "6.7.8" } });
      if (path === "about/user") return Response.json({ data: { id: state.user } });
      if (path === "user-groups") return Response.json(page([{ type: "user_groups", id: "1", attributes: { in_use: true, can_see_members: true, members: [{ you: true, user_id: state.user, roles: ["owner"] }] } }]));
      if (path === "accounts/22/transactions") return Response.json(page([g],2));
      if (path === "transactions/31") return Response.json({ data: g });
      if (["transaction-journals/11/links","transaction-journals/12/links","transactions/31/piggy-bank-events"].includes(path)) return Response.json(page([]));
      if (["accounts/21","accounts/22"].includes(path)) {
        const account = path.slice(-2), dest = account === "22";
        return Response.json({ data: { type: "accounts", id: account, attributes: { name: dest ? "Synthetic destination" : "Synthetic source", type: "asset", active: true, currency_id: "42", currency_code: "PHP", currency_decimal_places: 2, object_has_currency_setting: true, current_balance: day === "2025-05-31" ? dest ? "25.00" : "0.00" : dest ? "125.00" : "-100.00", current_balance_date: `${day ?? "2025-07-01"}T12:00:00+08:00` } } });
      }
      throw new Error("Unexpected path");
    };
    return { session: { base, token }, store, ownerSecret, enabled: () => state.enabled, transport };
  };
  return { make: (token:string)=>createProductionBatchExecution(makeOptions(token)), service:(token:string,accountId="22")=>createProductionBatchService(accountId,makeOptions(token)), group, writes, state, directory, checkpointDirectory };
}
it("production composition derives minimal Apply and recorded Undo, preserving sibling and recovering across token rotation", async () => setup(async ({ make, writes, group }) => {
  const a = make("synthetic-pat-a"), { owner, snapshot } = await a.collect(request);
  const before = structuredClone(group);
  const review = await a.engine.reviewApply(owner,snapshot,request);
  assert.equal((await a.engine.confirm(owner,review.token)).status,"complete");
  assert.deepEqual(writes,[wire(true)]);
  const b = make("synthetic-pat-b"), fresh = await b.collect(request);
  assert.equal(fresh.owner,owner);
  assert.equal((await b.engine.recover(owner,review.operationId)).completeAndCurrent,true);
  const undo = await b.engine.reviewUndo(owner,review.operationId);
  assert.equal((await b.engine.confirm(owner,undo.token)).status,"complete");
  assert.deepEqual(writes,[wire(true),wire(false)]);
  before.attributes.updated_at = group.attributes.updated_at;
  assert.deepEqual(group,before);
  assert.equal((await b.engine.recover(owner,undo.operationId)).completeAndCurrent,true);
}));
it("production confirmation withholds PUT when the eligibility gate is closed", async () => setup(async ({ make, writes, state }) => {
  const a = make("synthetic-pat"), { owner, snapshot } = await a.collect(request);
  const review = await a.engine.reviewApply(owner,snapshot,request); state.enabled = false;
  assert.equal((await a.engine.confirm(owner,review.token)).status,"not-enabled"); assert.deepEqual(writes,[]);
  await assert.rejects(a.engine.recover(owner,review.operationId));
  await assert.rejects(a.engine.confirm(owner,review.token));
}));
it("production rejection stays reserved and unchanged with no automatic retry", async () => setup(async ({ make, writes, state }) => {
  const a = make("synthetic-pat"), { owner, snapshot } = await a.collect(request);
  const review = await a.engine.reviewApply(owner,snapshot,request); state.reject = true;
  assert.equal((await a.engine.confirm(owner,review.token)).status,"stopped");
  assert.equal((await a.engine.recover(owner,review.operationId)).lastReservedObservation,"unchanged");
  await assert.rejects(a.engine.confirm(owner,review.token)); assert.deepEqual(writes,[wire(true)]);
}));
it("production Undo reauthenticates original Apply evidence after review", async () => setup(async ({ make, writes, directory }) => {
  const a = make("synthetic-pat"), { owner, snapshot } = await a.collect(request);
  const review = await a.engine.reviewApply(owner,snapshot,request); await a.engine.confirm(owner,review.token);
  const undo = await a.engine.reviewUndo(owner,review.operationId);
  const path = join(directory,`batch-${review.operationId}-plan.json`);
  await writeFile(path,(await readFile(path,"utf8"))+" ");
  await assert.rejects(a.engine.confirm(owner,undo.token)); assert.deepEqual(writes,[wire(true)]);
}));
it("production reader denies recovery when current authenticated user changes", async () => setup(async ({ make, state, writes }) => {
  const a = make("synthetic-pat"), { owner, snapshot } = await a.collect(request);
  const review = await a.engine.reviewApply(owner,snapshot,request); state.user = "2";
  assert.equal((await a.engine.confirm(owner,review.token)).status,"stale"); assert.deepEqual(writes,[]);
}));
it("minimum transport rejects non-minimal fields, duplicate IDs, mixed directions and no flag", async () => {
  let count = 0;
  const send = createMinimalBatchTransport({ session: { base, token: "synthetic-pat" }, enabled: () => true, transport: async () => { count++; return Response.json({}); } });
  for (const body of [
    { ...wire(true), group_title: null }, { ...wire(true), apply_rules: true },
    { ...wire(true), transactions: [{ transaction_journal_id: "11", reconciled: true, amount: "60" }, { transaction_journal_id: "12" }] },
    { ...wire(true), transactions: [{ transaction_journal_id: "11", reconciled: true }, { transaction_journal_id: "11" }] },
    { ...wire(true), transactions: [{ transaction_journal_id: "11", reconciled: true }, { transaction_journal_id: "12", reconciled: false }] },
    { ...wire(true), transactions: [{ transaction_journal_id: "11" }, { transaction_journal_id: "12" }] },
  ]) {
    assert.equal(validMinimalBatchWire(body),false); await assert.rejects(send(owner,"31",body as never));
  }
  await assert.rejects(send(owner,"31/extra",wire(true))); assert.equal(count,0);
});
it("minimum transport does not follow redirects or retry failed responses", async () => {
  for (const status of [302,422,500]) {
    let count = 0;
    const send = createMinimalBatchTransport({ session: { base, token: "synthetic-pat" }, enabled: () => true, transport: async (_input, options) => { count++; assert.equal(options?.redirect,"manual"); return new Response("private",{status,headers:{location:"https://example.invalid"}}); } });
    await assert.rejects(send(owner,"31",wire(true))); assert.equal(count,1);
  }
});

async function serviceReview(call: ReturnType<typeof createProductionBatchService>) {
  const p=await call({action:"inspect",accountId:"22",range:request.range});
  if (p.status!=="preview") throw Error("preview missing");
  const r=await call({action:"review-apply",accountId:"22",previewToken:p.token,statementEndingBalance:"125.00",selectedJournalIds:["11"]});
  if (r.status!=="review") throw Error("review missing");
  return r;
}
it("production service uses server-owned previews, confirms once and discovers operations across credential replacement", async()=>setup(async({service,writes})=>{
  const a=service("pat-a"), r=await serviceReview(a);
  const b=service("pat-b");
  const confirm={action:"confirm",accountId:"22",token:r.token,confirmed:true};
  await assert.rejects(b(confirm));
  await assert.rejects(a({...confirm,confirmed:false}));
  await assert.rejects(a({...confirm,body:wire(true)}));
  assert.equal((await a(confirm)).status,"complete");
  await assert.rejects(a(confirm));
  const history=await b({action:"history",accountId:"22"});
  if(history.status!=="history") throw Error();
  assert.equal(history.operations[0].operationId,r.operationId);
  const undo=await b({action:"review-undo",accountId:"22",operationId:r.operationId});
  if(undo.status!=="review") throw Error();
  assert.equal((await b({action:"confirm",accountId:"22",token:undo.token,confirmed:true})).status,"complete");
  await assert.rejects(b({action:"review-undo",accountId:"22",operationId:r.operationId}));
  assert.deepEqual(writes,[wire(true),wire(false)]);
}));
it("production service denies cross-account and changed-user recovery",async()=>setup(async({service,state})=>{
  const a=service("pat-a"), r=await serviceReview(a);
  await a({action:"confirm",accountId:"22",token:r.token,confirmed:true});
  await assert.rejects(service("pat-a","21")({action:"recover",accountId:"21",operationId:r.operationId}));
  state.user="2";
  await assert.rejects(a({action:"recover",accountId:"22",operationId:r.operationId}));
  const history=await a({action:"history",accountId:"22"});
  if(history.status!=="history") throw Error();
  assert.deepEqual(history.operations,[]);
}));
it("production service consumes confirmation when a cooperating writer holds the lock",async()=>setup(async({service,directory,writes})=>{
  const a=service("pat-a"), r=await serviceReview(a), confirm={action:"confirm",accountId:"22",token:r.token,confirmed:true};
  await withLedgerlyMutationLock(directory,async()=>{await assert.rejects(a(confirm));});
  await assert.rejects(a(confirm)); assert.deepEqual(writes,[]);
}));
it("production service rejects stale previews and malformed statement ranges",async()=>setup(async({service,group,writes})=>{
  const a=service("pat-a");
  for(const range of [{start:"2025-06-31",end:"2025-07-02"},{start:"2025-06-01",end:"2025-06-01"},{start:"2025-06-01",end:"2038-01-16"},{...request.range,today:"2025-07-01"}]) assert.throws(()=>productionStatementRequest("22",range));
  const p=await a({action:"inspect",accountId:"22",range:request.range});if(p.status!=="preview") throw Error();
  group.attributes.transactions[0].description="changed";
  await assert.rejects(a({action:"review-apply",accountId:"22",previewToken:p.token,statementEndingBalance:"125.00",selectedJournalIds:["11"]}));
  assert.deepEqual(writes,[]);
}));
it("production service cancels without sending and fails closed when permission changes",async()=>setup(async({service,state,writes})=>{
  const a=service("pat-a"), r=await serviceReview(a);
  assert.equal((await a({action:"cancel",accountId:"22",token:r.token})).status,"cancelled");
  await assert.rejects(a({action:"confirm",accountId:"22",token:r.token,confirmed:true}));
  const next=await serviceReview(a);state.enabled=false;
  await assert.rejects(a({action:"confirm",accountId:"22",token:next.token,confirmed:true}));
  assert.deepEqual(writes,[]);
}));

it("production storage capacity rejects before the plan or any PUT and releases the execution lock", async () => setup(async ({ make, writes, directory }) => {
  const a = make("synthetic-pat"), { owner, snapshot } = await a.collect(request);
  const review = await a.engine.reviewApply(owner,snapshot,request);
  const filler=join(directory,"synthetic-capacity-test");
  await writeFile(filler,"");
  await truncate(filler,4 * 1024 * 1024);
  const before=await readFile(join(directory,"operations-a.jsonl"));
  assert.equal((await a.engine.confirm(owner,review.token)).status,"blocked");
  assert.deepEqual(writes,[]);
  assert.deepEqual(await readFile(join(directory,"operations-a.jsonl")),before);
  assert.deepEqual(await readFile(join(directory,"operations-b.jsonl")),before);
  assert.deepEqual((await readdir(directory)).sort(),["operations-a.jsonl","operations-b.jsonl","synthetic-capacity-test"]);
  await assert.rejects(a.engine.confirm(owner,review.token));
  await rm(filler);
  const next=await a.engine.reviewApply(owner,snapshot,request);
  assert.equal((await a.engine.confirm(owner,next.token)).status,"complete");
  assert.deepEqual(writes,[wire(true)]);
},16 * 1024 * 1024));
it("production checkpoint rejects rolling both evidence mirrors back together",async()=>setup(async({make,service,directory,checkpointDirectory,writes})=>{
  const a=make("synthetic-pat"), {owner,snapshot}=await a.collect(request);
  const primary=join(directory,"operations-a.jsonl"), mirror=join(directory,"operations-b.jsonl"), anchor=join(checkpointDirectory,"operations-checkpoint.jsonl");
  const before=await readFile(primary);
  const review=await a.engine.reviewApply(owner,snapshot,request);
  assert.equal((await a.engine.confirm(owner,review.token)).status,"complete");
  const current=await readFile(anchor);
  assert.notDeepEqual(current,before);
  await writeFile(primary,before); await writeFile(mirror,before);
  const b=make("synthetic-pat-restarted");
  await assert.rejects(service("synthetic-pat-restarted")({action:"history",accountId:"22"}));
  await assert.rejects(b.engine.recover(owner,review.operationId));
  await assert.rejects(b.engine.reviewUndo(owner,review.operationId));
  assert.deepEqual(await readFile(anchor),current);
  assert.deepEqual(await readFile(primary),before);
  assert.deepEqual(await readFile(mirror),before);
  assert.deepEqual(writes,[wire(true)]);
}));
it("missing checkpoint after review blocks confirmation before transport",async()=>setup(async({make,checkpointDirectory,writes})=>{
  const a=make("synthetic-pat"),{owner,snapshot}=await a.collect(request);
  const review=await a.engine.reviewApply(owner,snapshot,request);
  await rm(join(checkpointDirectory,"operations-checkpoint.jsonl"));
  await assert.rejects(a.engine.confirm(owner,review.token));
  assert.deepEqual(writes,[]);
}));
