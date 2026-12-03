import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, writeFile, unlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "vitest";
import { createBatchStore, provisionBatchStore, type BatchStorePlan } from "../lib/firefly/reconciliation-batch-store";
const owner = "a".repeat(64), other = "b".repeat(64), digest = "c".repeat(64);
function plan(): BatchStorePlan { return { operationId: randomUUID(), owner, accountId: "41", direction: "apply", originalApply: null, groups: ["31", "32"], endpoints: ["41", "42"], reviewDigest: digest, candidateDigests: [digest, digest] }; }
async function fixture(run: (config: Parameters<typeof createBatchStore>[0], p: BatchStorePlan) => Promise<void>, provision = true) {
  const directory = await mkdtemp(join(tmpdir(), "ledgerly-batch-store-"));
  const c = { directory, storeId: randomUUID(), secret: "d".repeat(64) };
  try { if (provision) await provisionBatchStore(c); await run(c, plan()); } finally { await rm(directory, { recursive: true, force: true }); }
}
async function complete(s: ReturnType<typeof createBatchStore>, p: BatchStorePlan) {
  await s.register(owner, p);
  for (const g of p.groups) { await s.reserve(owner, p.operationId, g, digest); await s.observe(owner, p.operationId, g, "expected", digest); }
}
it("requires explicit provisioning and rejects a missing inventory", () => fixture(async (c,p) => {
  await assert.rejects(createBatchStore(c).read(owner,p.operationId));
  await assert.rejects(createBatchStore(c).register(owner,p));
}, false));
it("retains reserved uncertainty across process-object restart", () => fixture(async(c,p) => {
  const s = createBatchStore(c); await s.register(owner,p); await s.reserve(owner,p.operationId,"31",digest);
  const restarted = createBatchStore(c); const r = await restarted.read(owner,p.operationId);
  assert.equal(r.progress.status,"blocked"); assert.equal(r.rows[0].evidenceDigest,null);
  await assert.rejects(restarted.reserve(owner,p.operationId,"31",digest));
  await assert.rejects(restarted.reserve(owner,p.operationId,"32",digest));
  await restarted.observe(owner,p.operationId,"31","expected",digest);
  assert.deepEqual((await restarted.read(owner,p.operationId)).progress.remaining,["32"]);
}));
it("blocks other plans until complete including overlapping endpoints and other owners", () => fixture(async(c,p) => {
  const s = createBatchStore(c); await s.register(owner,p);
  await assert.rejects(s.register(other,{...plan(),owner:other}));
  await assert.rejects(s.register(owner,plan()));
}));
it("rejects cross-owner reads, reservations and observations", () => fixture(async(c,p) => {
  const s = createBatchStore(c); await s.register(owner,p);
  await assert.rejects(s.read(other,p.operationId)); await assert.rejects(s.reserve(other,p.operationId,"31",digest));
  await s.reserve(owner,p.operationId,"31",digest); await assert.rejects(s.observe(other,p.operationId,"31","expected",digest));
}));
it("rejects out-of-order reservations and observations of unreserved groups", () => fixture(async(c,p) => {
  const s = createBatchStore(c); await s.register(owner,p);
  await assert.rejects(s.reserve(owner,p.operationId,"32",digest)); await assert.rejects(s.observe(owner,p.operationId,"31","expected",digest));
  await s.reserve(owner,p.operationId,"31",digest);
  await s.observe(owner,p.operationId,"31","unchanged",digest);
  await assert.rejects(s.reserve(owner,p.operationId,"31",digest)); await assert.rejects(s.reserve(owner,p.operationId,"32",digest));
}));
it("allows only one competing worker to reserve a group", () => fixture(async(c,p) => {
  const s = createBatchStore(c); await s.register(owner,p);
  const results = await Promise.allSettled([s.reserve(owner,p.operationId,"31",digest),createBatchStore(c).reserve(owner,p.operationId,"31",digest)]);
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1); assert.equal((await s.read(owner,p.operationId)).rows.length,1);
}));
it("never automatically removes an abandoned lock", () => fixture(async(c,p) => {
  const s = createBatchStore(c); await s.register(owner,p); const lock = join(c.directory,"operations.lock"); await writeFile(lock,"abandoned");
  await assert.rejects(s.reserve(owner,p.operationId,"31",digest)); assert.equal(await readFile(lock,"utf8"),"abandoned");
}));
it("rejects a missing mirror, truncated suffix or interrupted append", () => fixture(async(c,p) => {
  const s = createBatchStore(c); const a=join(c.directory,"operations-a.jsonl"), b=join(c.directory,"operations-b.jsonl"); const initial=await readFile(a); await s.register(owner,p);
  const saved=await readFile(b); await writeFile(b,initial); await assert.rejects(s.read(owner,p.operationId));
  await writeFile(b,saved.subarray(0,saved.length-1)); await assert.rejects(s.read(owner,p.operationId));
  await unlink(b); await assert.rejects(s.read(owner,p.operationId));
}));
it("rejects a modification to both mirrors and the wrong signing key or identity", () => fixture(async(c,p) => {
  const s = createBatchStore(c); await s.register(owner,p);
  await assert.rejects(createBatchStore({...c,secret:other}).read(owner,p.operationId));
  await assert.rejects(createBatchStore({...c,storeId:randomUUID()}).read(owner,p.operationId));
  for (const f of ["operations-a.jsonl","operations-b.jsonl"]) { const path=join(c.directory,f); await writeFile(path,(await readFile(path,"utf8")).replace('"accountId":"41"','"accountId":"42"')); }
  await assert.rejects(s.read(owner,p.operationId));
}));
it("keeps original apply immutable and allows one separately recorded inverse", () => fixture(async(c,p) => {
  const s=createBatchStore(c); await complete(s,p); const original=await s.read(owner,p.operationId);
  const u={...p,operationId:randomUUID(),direction:"undo" as const,originalApply:p.operationId};
  await assert.rejects(s.register(other,{...u,owner:other})); await assert.rejects(s.register(owner,{...u,groups:["32","31"]}));
  await complete(s,u); assert.deepEqual(await s.read(owner,p.operationId),original);
  await assert.rejects(s.register(owner,{...u,operationId:randomUUID()}));
}));
it("does not accept arbitrary undo or malformed plan records", () => fixture(async(c,p) => {
  const s=createBatchStore(c); await assert.rejects(s.register(owner,{...p,direction:"undo",originalApply:randomUUID()}));
  for (const bad of [{...p,groups:["31","31"]},{...p,candidateDigests:[]},{...p,endpoints:["42"]},{...p,reviewDigest:"wrong"}]) await assert.rejects(s.register(owner,bad));
}));
it("blocks continuation when earlier stored observations drift", () => fixture(async(c,p) => {
  const s=createBatchStore(c); await s.register(owner,p); await s.reserve(owner,p.operationId,"31",digest); await s.observe(owner,p.operationId,"31","expected",digest); await s.observe(owner,p.operationId,"31","uncertain",digest);
  await assert.rejects(s.reserve(owner,p.operationId,"32",digest));
}));
it("does not overwrite an existing store during provisioning", () => fixture(async(c,p) => {
  const s=createBatchStore(c); await s.register(owner,p); await assert.rejects(provisionBatchStore(c)); assert.equal((await s.read(owner,p.operationId)).plan.operationId,p.operationId);
}));

it("capacity preflight leaves both signed inventories unchanged and validates a whole operation", () => fixture(async(c,p) => {
  const s=createBatchStore(c), initial=await readFile(join(c.directory,"operations-a.jsonl"));
  assert.equal(await s.operationFits(owner,p),true);
  await assert.rejects(s.operationFits(other,p));
  await assert.rejects(s.operationFits(owner,{...p,direction:"undo",originalApply:randomUUID()}));
  assert.deepEqual(await readFile(join(c.directory,"operations-a.jsonl")),initial);
  assert.deepEqual(await readFile(join(c.directory,"operations-b.jsonl")),initial);
  await s.register(owner,p);
  await assert.rejects(s.operationFits(owner,plan()));
}));
