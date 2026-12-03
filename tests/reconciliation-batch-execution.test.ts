import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "vitest";
import fixture from "./fixtures/reconciliation-flag-group.json";
import { createBatchExecution } from "../lib/firefly/reconciliation-batch-execution";
import { provisionBatchStore } from "../lib/firefly/reconciliation-batch-store";
import type { ExpandedSnapshot, ExpandedRequest, GeometryCandidate } from "../lib/firefly/reconciliation-expanded-plan";

type Raw = typeof fixture;
const associations = (g: Raw) => ({ groupId: g.id, goalEvents: { complete: true, ids: [] as string[] }, journalLinks: g.attributes.transactions.map(s => ({ journalId: s.transaction_journal_id, complete: true, ids: [] as string[] })) });
function statement(groups: Raw[], accountId = "22", opening = "25.00", closing = "125.00", ending = "85.00", selectedJournalIds = ["11"]) {
  const range = { start: "2025-06-01", end: "2025-06-30" }, today = "2025-07-01", currencyCode = groups[0].attributes.transactions[0].currency_code;
  const endpoints = new Map<string, ExpandedSnapshot["endpoints"][number]>();
  for (const g of groups) for (const s of g.attributes.transactions) for (const side of ["source", "destination"] as const) {
    const id = s[`${side}_id`], type = s[`${side}_type`];
    endpoints.set(id, { id, attributes: { name: s[`${side}_name`], type: type === "Asset account" ? "asset" : type === "Revenue account" ? "revenue" : "expense", active: true, object_has_currency_setting: true, currency_id: s.currency_id, currency_code: currencyCode, currency_decimal_places: 2 } });
  }
  const snapshot: ExpandedSnapshot = { complete: true, accountId, userId: "1", userGroupId: "1", range, today, opening: { accountId, day: "2025-05-31", currencyCode, amount: opening }, closing: { accountId, day: range.end, currencyCode, amount: closing }, groups, endpoints: [...endpoints.values()], associations: groups.map(associations) };
  const request: ExpandedRequest = { accountId, range, today, statementEndingBalance: ending, selectedJournalIds };
  return { snapshot, request };
}

const owner = "a".repeat(64), stranger = "b".repeat(64);
function input() {
  const a = structuredClone(fixture), b = structuredClone(fixture);
  b.id = "32"; b.attributes.transactions.forEach((r, i) => { r.transaction_journal_id = String(13+i); });
  return statement([a,b], "22", "25", "225", "145", ["11", "13"]);
}
async function setup(fn: (h: Awaited<ReturnType<typeof harness>>) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "ledgerly-batch-exec-"));
  try { await fn(await harness(directory)); } finally { await rm(directory, { recursive: true, force: true }); }
}
async function harness(directory: string) {
  const config = { directory, secret: "c".repeat(64), storeId: "11111111-1111-4111-8111-111111111111" };
  await provisionBatchStore(config);
  const { snapshot, request } = input();
  const h = { current: structuredClone(snapshot), calls: [] as string[], mode: "normal", reads: 0, failRead: 0, request, snapshot, config };
  const adapter = {
    read: async () => { h.reads++; if (h.failRead === h.reads) throw new Error("Read unavailable"); return structuredClone(h.current); },
    send: async (_owner: string, c: GeometryCandidate) => {
      h.calls.push(c.groupId);
      if (h.mode === "unchanged") throw new Error("Transport unavailable");
      const g = (h.current.groups as Raw[]).find(g => g.id === c.groupId)!;
      for (const r of g.attributes.transactions) r.reconciled = c.body.transactions!.find(x => x.transaction_journal_id === r.transaction_journal_id)!.reconciled!;
      g.attributes.updated_at = "2025-06-16T12:00:00+08:00";
      if (h.mode === "drift") h.current.closing.amount = "226";
      if (h.mode === "lost-response") throw new Error("Response unavailable");
    },
  };
  return { ...h, h, adapter, engine: createBatchExecution(config, adapter), review: () => createBatchExecution(config, adapter) };
}
it("applies two groups and verifies a recorded undo after reopening the engine", async () => setup(async ({ h, engine, config, adapter }) => {
  const r = await engine.reviewApply(owner, h.snapshot, h.request);
  const result = await engine.confirm(owner, r.token);
  assert.equal(result.status, "complete"); assert.deepEqual(h.calls, ["31", "32"]);
  const restarted = createBatchExecution(config, adapter);
  assert.equal((await restarted.recover(owner, r.operationId)).completeAndCurrent, true);
  const undo = await restarted.reviewUndo(owner, r.operationId);
  assert.equal((await restarted.confirm(owner, undo.token)).status, "complete");
  assert.deepEqual(h.calls, ["31", "32", "31", "32"]);
  for (const g of h.current.groups as Raw[]) assert.deepEqual(g.attributes.transactions.map(x => x.reconciled), [false,false]);
  assert.equal((await restarted.recover(owner, undo.operationId)).completeAndCurrent, true);
}));
it("rejects another owner, and consumes confirmation only once", async () => setup(async ({ h, engine }) => {
  const r = await engine.reviewApply(owner, h.snapshot, h.request);
  await assert.rejects(engine.confirm(stranger, r.token));
  await engine.confirm(owner, r.token); await assert.rejects(engine.confirm(owner, r.token));
  await assert.rejects(engine.recover(stranger, r.operationId)); assert.equal(h.calls.length, 2);
}));
it("blocks a stale confirmation before registering or sending", async () => setup(async ({ h, engine }) => {
  const r = await engine.reviewApply(owner, h.snapshot, h.request);
  h.current.closing.amount = "226";
  assert.equal((await engine.confirm(owner, r.token)).status, "stale"); assert.equal(h.calls.length, 0);
}));
for (const mode of ["unchanged", "drift", "lost-response"] as const) it(`stops after ${mode} and recovery sends nothing`, async () => setup(async ({ h, engine }) => {
  const r = await engine.reviewApply(owner, h.snapshot, h.request); h.mode = mode;
  assert.equal((await engine.confirm(owner, r.token)).status, "stopped");
  assert.deepEqual(h.calls, ["31"]);
  const recovered = await engine.recover(owner, r.operationId);
  assert.equal(recovered.completeAndCurrent, false); assert.equal(h.calls.length, 1);
  assert.equal(recovered.progress.status, mode === "lost-response" ? "fresh-review-required" : "blocked");
  await assert.rejects(engine.reviewUndo(owner, r.operationId));
}));
it("stops on unavailable readback without replaying a reserved submission", async () => setup(async ({ h, engine }) => {
  const r = await engine.reviewApply(owner, h.snapshot, h.request); h.failRead = h.reads + 3;
  assert.equal((await engine.confirm(owner, r.token)).status, "stopped");
  const recovery = await engine.recover(owner, r.operationId);
  assert.equal(recovery.progress.status, "blocked"); assert.equal(recovery.lastReservedObservation, "expected"); assert.deepEqual(h.calls,["31"]);
}));
it("rejects changed plan evidence and refuses undo", async () => setup(async ({ h, engine, config }) => {
  const r = await engine.reviewApply(owner, h.snapshot, h.request); await engine.confirm(owner, r.token);
  const path = join(config.directory, `batch-${r.operationId}-plan.json`);
  await writeFile(path, (await readFile(path,"utf8")) + " ");
  await assert.rejects(engine.reviewUndo(owner, r.operationId)); assert.equal(h.calls.length,2);
}));
it("rejects missing observed evidence before constructing undo", async () => setup(async ({ h, engine, config }) => {
  const r = await engine.reviewApply(owner, h.snapshot, h.request); await engine.confirm(owner, r.token);
  await rm(join(config.directory, `batch-${r.operationId}-after-0.json`));
  await assert.rejects(engine.reviewUndo(owner, r.operationId)); assert.equal(h.calls.length,2);
}));
it("rejects simultaneous competing confirmation across engine instances", async () => setup(async ({ h, engine, config, adapter }) => {
  const second = createBatchExecution(config, adapter);
  const a = await engine.reviewApply(owner,h.snapshot,h.request), b = await second.reviewApply(owner,h.snapshot,h.request);
  const results = await Promise.allSettled([engine.confirm(owner,a.token),second.confirm(owner,b.token)]);
  assert.equal(results.filter(x => x.status === "fulfilled" && x.value.status === "complete").length,1);
  assert.equal(h.calls.length,2);
  assert.equal((await readdir(config.directory)).includes("execution.lock"),false);
}));
it("rejects undo if complete live state changed after apply", async () => setup(async ({ h, engine }) => {
  const r = await engine.reviewApply(owner,h.snapshot,h.request); await engine.confirm(owner,r.token);
  h.current.endpoints[0].attributes.name = "Different";
  await assert.rejects(engine.reviewUndo(owner,r.operationId)); assert.equal(h.calls.length,2);
}));

it("blocks a null single-group title even when the offline planner accepts it", async () => setup(async ({ h, engine }) => {
  const g = structuredClone(fixture); g.attributes.transactions.splice(1); Object.assign(g.attributes, { group_title: null });
  const { snapshot, request } = statement([g], "22", "25", "85", "85", ["11"]);
  h.current = snapshot;
  await assert.rejects(engine.reviewApply(owner, snapshot, request)); assert.equal(h.calls.length, 0);
}));
it("invalidates an unconsumed token after a new engine instance opens", async () => setup(async ({ h, engine, config, adapter }) => {
  const r = await engine.reviewApply(owner, h.snapshot, h.request);
  await assert.rejects(createBatchExecution(config, adapter).confirm(owner, r.token)); assert.equal(h.calls.length,0);
}));
it("rejects tampering with an unchanged readback", async () => setup(async ({ h, engine, config }) => {
  const r = await engine.reviewApply(owner,h.snapshot,h.request); h.mode = "unchanged";
  await engine.confirm(owner,r.token);
  await rm(join(config.directory, `batch-${r.operationId}-after-0.json`));
  await assert.rejects(engine.recover(owner,r.operationId)); assert.deepEqual(h.calls,["31"]);
}));

function addDatedEvidence(s: ExpandedSnapshot) {
  for (const e of s.endpoints) {
    Object.assign(e.attributes, { current_balance: "100.00", current_balance_date: "2025-07-01T12:00:00+08:00" });
    Object.assign(e, { dated: ["2025-05-31", "2025-06-30"].map(day => ({ id: e.id, attributes: { ...e.attributes, current_balance_date: `${day}T12:00:00+08:00` } })) });
  }
}
it("preserves exact reserved evidence and recovers across undated date drift", async () => setup(async ({ h, config, adapter }) => {
  addDatedEvidence(h.current); addDatedEvidence(h.snapshot);
  const changing = { ...adapter, read: async () => {
    const result = await adapter.read();
    for (const e of result.endpoints) e.attributes.current_balance_date = `2025-07-01T12:00:${String(h.reads).padStart(2, "0")}+08:00`;
    return result;
  } };
  const engine = createBatchExecution(config, changing);
  const r = await engine.reviewApply(owner, h.snapshot, h.request);
  assert.equal((await engine.confirm(owner, r.token)).status, "complete");
  const restarted = createBatchExecution(config, changing);
  assert.equal((await restarted.recover(owner, r.operationId)).completeAndCurrent, true);
  const undo = await restarted.reviewUndo(owner, r.operationId);
  assert.equal((await restarted.confirm(owner, undo.token)).status, "complete");
  assert.deepEqual(h.calls, ["31", "32", "31", "32"]);
  const path = join(config.directory, `batch-${r.operationId}-before-0.json`);
  await writeFile(path, (await readFile(path, "utf8")) + " ");
  await assert.rejects(restarted.recover(owner, r.operationId));
}));
it("refuses drift in a balance at confirmation", async () => setup(async ({ h, engine }) => {
  addDatedEvidence(h.snapshot); addDatedEvidence(h.current);
  const r = await engine.reviewApply(owner, h.snapshot, h.request);
  h.current.endpoints[0].attributes.current_balance_date = "2025-07-01T12:00:01+08:00";
  h.current.endpoints[0].attributes.current_balance = "101.00";
  assert.equal((await engine.confirm(owner, r.token)).status, "stale"); assert.equal(h.calls.length, 0);
}));

it("refuses a dated balance change and missing dated evidence despite undated drift", async () => setup(async ({ h, engine }) => {
  addDatedEvidence(h.snapshot); addDatedEvidence(h.current);
  const r = await engine.reviewApply(owner, h.snapshot, h.request);
  const e = h.current.endpoints[0];
  e.attributes.current_balance_date = "2025-07-01T12:00:01+08:00";
  const dated = (e as typeof e & { dated: { attributes: Record<string, unknown> }[] }).dated;
  dated[0].attributes.current_balance = "101.00";
  assert.equal((await engine.confirm(owner, r.token)).status, "stale");
  assert.equal(h.calls.length, 0);
  await assert.rejects(engine.reviewApply(owner, h.snapshot, h.request));
  dated[0].attributes.current_balance = "100.00";
  Reflect.deleteProperty(e, "dated");
  await assert.rejects(engine.reviewApply(owner, h.snapshot, h.request));
  assert.equal(h.calls.length, 0);
}));

it("minimal production branch preserves two-group order and recorded inverse after restart", async () => setup(async ({ h, config, adapter }) => {
  const writes: { groupId: string; body: unknown }[] = [];
  const minimalAdapter = {
    read: adapter.read, canSend: () => true,
    sendMinimal: async (_owner: string, groupId: string, body: GeometryCandidate["body"]) => {
      writes.push({ groupId, body: structuredClone(body) });
      const g = (h.current.groups as Raw[]).find(row => row.id === groupId)!;
      for (const row of body.transactions ?? []) if (typeof row.reconciled === "boolean") {
        g.attributes.transactions.find(x => x.transaction_journal_id === row.transaction_journal_id)!.reconciled = row.reconciled;
      }
      g.attributes.updated_at = "2025-06-16T12:00:00+08:00";
    },
  };
  const engine = createBatchExecution(config,minimalAdapter);
  const apply = await engine.reviewApply(owner,h.snapshot,h.request);
  assert.equal((await engine.confirm(owner,apply.token)).status,"complete");
  const restarted = createBatchExecution(config,minimalAdapter);
  const undo = await restarted.reviewUndo(owner,apply.operationId);
  assert.equal((await restarted.confirm(owner,undo.token)).status,"complete");
  assert.deepEqual(writes, [true,false].flatMap(reconciled => ["31","32"].map((groupId,i) => ({ groupId, body: { group_title: fixture.attributes.group_title, apply_rules: false, fire_webhooks: false, transactions: [{ transaction_journal_id: String(11+i*2), reconciled }, { transaction_journal_id: String(12+i*2) }] } }))));
  assert.equal((await restarted.recover(owner,undo.operationId)).completeAndCurrent,true);
}));

// Production suffix review uses the actual minimum-wire path and three signed
// inventories. The synthetic backend never receives an HTTP request.
async function productionSuffixFixture(run: (h: Awaited<ReturnType<typeof suffixHarness>>) => Promise<void>) {
  const root=await mkdtemp(join(tmpdir(),"ledgerly-suffix-"));
  try { await run(await suffixHarness(root)); } finally { await rm(root,{recursive:true,force:true}); }
}
async function suffixHarness(root:string) {
  const {mkdir}=await import("node:fs/promises");
  const directory=join(root,"evidence"),checkpointDirectory=join(root,"checkpoint");
  await mkdir(directory); await mkdir(checkpointDirectory);
  const config={directory,checkpointDirectory,secret:"c".repeat(64),storeId:"11111111-1111-4111-8111-111111111111",productionStorage:true as const};
  await provisionBatchStore(config);
  const {snapshot,request}=input();
  const h={current:structuredClone(snapshot),calls:[] as string[],mode:"normal",snapshot,request,config};
  const make=()=>createBatchExecution(config,{
    read:async()=>structuredClone(h.current),canSend:()=>true,
    sendMinimal:async(_owner,groupId,body)=>{
      h.calls.push(groupId);
      if(h.mode==="unchanged") throw Error("synthetic rejection");
      const g=(h.current.groups as Raw[]).find(g=>g.id===groupId)!;
      for(const row of body.transactions??[]) if(typeof row.reconciled==="boolean") g.attributes.transactions.find(r=>r.transaction_journal_id===row.transaction_journal_id)!.reconciled=row.reconciled;
      g.attributes.updated_at="2025-06-16T12:00:00+08:00";
      if(h.mode==="lost-response") throw Error("synthetic lost response");
    },
  });
  return {h,make};
}
it("fresh production suffix review continues Apply and recorded Undo without resending a verified group",()=>productionSuffixFixture(async({h,make})=>{
  const engine=make(),r=await engine.reviewApply(owner,h.snapshot,h.request);
  h.mode="lost-response";
  assert.equal((await engine.confirm(owner,r.token)).status,"stopped");
  assert.deepEqual(h.calls,["31"]);
  const planPath=join(h.config.directory,`batch-${r.operationId}-plan.json`),original=await readFile(planPath);
  const prefix=await readFile(join(h.config.directory,`batch-${r.operationId}-after-0.json`));
  const restarted=make();
  assert.equal((await restarted.recover(owner,r.operationId)).canReviewRemaining,true);
  await assert.rejects(restarted.reviewRemaining(stranger,r.operationId));
  const next=await restarted.reviewRemaining(owner,r.operationId);
  assert.equal(next.operationId,r.operationId);assert.equal(next.continuation,true);
  assert.deepEqual(next.groups.map(g=>g.groupId),["32"]);
  assert.deepEqual(h.calls,["31"]);
  h.mode="normal";
  assert.equal((await restarted.confirm(owner,next.token)).status,"complete");
  await assert.rejects(restarted.confirm(owner,next.token));
  assert.deepEqual(h.calls,["31","32"]);
  assert.deepEqual(await readFile(planPath),original);
  assert.deepEqual(await readFile(join(h.config.directory,`batch-${r.operationId}-after-0.json`)),prefix);
  const undo=await restarted.reviewUndo(owner,r.operationId);h.mode="lost-response";
  assert.equal((await restarted.confirm(owner,undo.token)).status,"stopped");
  const last=make(),remaining=await last.reviewRemaining(owner,undo.operationId);
  assert.deepEqual(remaining.groups.map(g=>g.groupId),["32"]);
  h.mode="normal";assert.equal((await last.confirm(owner,remaining.token)).status,"complete");
  assert.deepEqual(h.calls,["31","32","31","32"]);
  assert.equal((await last.recover(owner,undo.operationId)).completeAndCurrent,true);
  assert.deepEqual((h.current.groups as Raw[]).map(g=>g.attributes.transactions.map(r=>r.reconciled)),[[false,false],[false,false]]);
  const a=await readFile(join(h.config.directory,"operations-a.jsonl"));
  assert.deepEqual(await readFile(join(h.config.checkpointDirectory,"operations-checkpoint.jsonl")),a);
}));
it("suffix review refuses a reserved unchanged group and leaves evidence intact",()=>productionSuffixFixture(async({h,make})=>{
  const a=make(),r=await a.reviewApply(owner,h.snapshot,h.request);h.mode="unchanged";
  await a.confirm(owner,r.token);const b=make(),before=await readFile(join(h.config.directory,"operations-a.jsonl"));
  assert.equal((await b.recover(owner,r.operationId)).canReviewRemaining,false);
  await assert.rejects(b.reviewRemaining(owner,r.operationId));await assert.rejects(b.reviewUndo(owner,r.operationId));
  assert.deepEqual(h.calls,["31"]);assert.deepEqual(await readFile(join(h.config.directory,"operations-a.jsonl")),before);
}));
it("suffix confirmation refuses stale state and consumes the review",()=>productionSuffixFixture(async({h,make})=>{
  const a=make(),r=await a.reviewApply(owner,h.snapshot,h.request);h.mode="lost-response";await a.confirm(owner,r.token);
  const b=make(),next=await b.reviewRemaining(owner,r.operationId);h.current.closing.amount="226";
  assert.equal((await b.confirm(owner,next.token)).status,"stale");await assert.rejects(b.confirm(owner,next.token));
  assert.deepEqual(h.calls,["31"]);await assert.rejects(b.reviewRemaining(owner,r.operationId));
}));
it("recovery reports retained lock and refuses a remaining review without removing it",()=>productionSuffixFixture(async({h,make})=>{
  const a=make(),r=await a.reviewApply(owner,h.snapshot,h.request);h.mode="lost-response";await a.confirm(owner,r.token);
  const path=join(h.config.directory,"execution.lock");await writeFile(path,"abandoned");
  const b=make(),recovery=await b.recover(owner,r.operationId);
  assert.deepEqual(recovery.locks,["execution.lock"]);assert.equal(recovery.canReviewRemaining,false);
  await assert.rejects(b.reviewRemaining(owner,r.operationId));assert.equal(await readFile(path,"utf8"),"abandoned");assert.deepEqual(h.calls,["31"]);
}));
it("suffix review refuses unreserved orphan evidence",()=>productionSuffixFixture(async({h,make})=>{
  const a=make(),r=await a.reviewApply(owner,h.snapshot,h.request);h.mode="lost-response";await a.confirm(owner,r.token);
  const path=join(h.config.directory,`batch-${r.operationId}-before-1.json`);await writeFile(path,"orphan");
  assert.equal((await make().recover(owner,r.operationId)).canReviewRemaining,false);
  assert.equal((await make().recover(owner,r.operationId)).orphanedEvidence,true);
  await assert.rejects(make().reviewRemaining(owner,r.operationId));assert.equal(await readFile(path,"utf8"),"orphan");assert.deepEqual(h.calls,["31"]);
}));
