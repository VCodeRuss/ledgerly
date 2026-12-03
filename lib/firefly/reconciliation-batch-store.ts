import { createHmac, timingSafeEqual } from "node:crypto";
import { lstat, open, readFile, readdir, realpath, statfs, unlink } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { MAX_RECONCILIATION_GROUPS, reconciliationBatchProgress, type BatchObservation } from "./reconciliation-batch-progress";

// Offline storage boundary. Only server-owned, independently verified digests
// may enter this store. It does not perform or authorize backend transport.
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_EVENTS = 20000;
export const MAX_BATCH_EVIDENCE_BYTES = 4 * 1024 * 1024;
export const MAX_PRODUCTION_STORE_BYTES = 1024 * 1024 * 1024;
const DISK_HEADROOM = 8 * 1024 * 1024;
// Directory-entry sync on Linux production filesystems. Windows authoring
// checks exercise file sync, not portable directory-entry crash durability.
export async function syncBatchDirectory(dir: string) {
  if (process.platform === "win32") return;
  const handle = await open(dir, "r");
  try { await handle.sync(); } finally { await handle.close(); }
}
const hex = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const uuid = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const id = (v: unknown): v is string => typeof v === "string" && /^[1-9]\d{0,15}$/.test(v);
const fail = (): never => { throw new Error("Reconciliation storage unavailable or invalid"); };
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;
const keys = (v: unknown, expected: string[]): v is Record<string, unknown> => object(v) && Object.keys(v).length === expected.length && expected.every(k => Object.hasOwn(v, k));
const ids = (v: unknown, max: number): v is string[] => Array.isArray(v) && v.length > 0 && v.length <= max && Array.from(v).every(id) && new Set(v).size === v.length;
export type BatchStorePlan = { operationId: string; owner: string; accountId: string; direction: "apply" | "undo"; originalApply: string | null; groups: string[]; endpoints: string[]; reviewDigest: string; candidateDigests: string[] };
type Event = { kind: "plan"; plan: BatchStorePlan } | { kind: "reserve"; operationId: string; groupId: string; freshDigest: string } | { kind: "observe"; operationId: string; groupId: string; outcome: BatchObservation; evidenceDigest: string };
type Row = { groupId: string; freshDigest: string; observation: BatchObservation; evidenceDigest: string | null };
type Operation = { plan: BatchStorePlan; rows: Row[] };
type StoreConfig = { directory: string; storeId: string; secret: string; productionStorage?: true; checkpointDirectory?: string; maxEvidenceBytes?: number };
const names = ["operations-a.jsonl", "operations-b.jsonl"] as const;
function signature(c: StoreConfig, seq: number, prev: string, event: unknown) { return createHmac("sha256", Buffer.from(c.secret, "hex")).update(JSON.stringify(["ledgerly-batch-store-v1", c.storeId, seq, prev, event])).digest("hex"); }
function equalMac(a: unknown, b: string) { return hex(a) && timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex")); }
function planValid(p: unknown): p is BatchStorePlan {
  return keys(p, ["operationId", "owner", "accountId", "direction", "originalApply", "groups", "endpoints", "reviewDigest", "candidateDigests"]) && uuid(p.operationId) && hex(p.owner) && id(p.accountId) && (p.direction === "apply" ? p.originalApply === null : p.direction === "undo" && uuid(p.originalApply)) && ids(p.groups, MAX_RECONCILIATION_GROUPS) && ids(p.endpoints, 200) && p.endpoints.includes(p.accountId) && hex(p.reviewDigest) && Array.isArray(p.candidateDigests) && p.candidateDigests.length === p.groups.length && Array.from(p.candidateDigests).every(hex);
}
function progress(op: Operation) { return reconciliationBatchProgress(op.plan.groups, op.rows.map(r => ({ groupId: r.groupId, observation: r.observation }))); }
function replay(ops: Map<string, Operation>, event: unknown) {
  if (!object(event)) return fail();
  if (event.kind === "plan") {
    if (!keys(event, ["kind", "plan"]) || !planValid(event.plan)) return fail();
    const p = event.plan;
    if (ops.has(p.operationId) || [...ops.values()].some(op => progress(op).status !== "complete")) return fail();
    if (p.direction === "undo") {
      const original = ops.get(p.originalApply!);
      if (!original || original.plan.direction !== "apply" || original.plan.owner !== p.owner || original.plan.accountId !== p.accountId || progress(original).status !== "complete" || JSON.stringify(original.plan.groups) !== JSON.stringify(p.groups) || JSON.stringify(original.plan.endpoints) !== JSON.stringify(p.endpoints) || [...ops.values()].some(op => op.plan.originalApply === p.originalApply)) return fail();
    }
    ops.set(p.operationId, { plan: p, rows: [] });
    return;
  }
  if (!uuid(event.operationId) || !id(event.groupId)) return fail();
  const op = ops.get(event.operationId);
  if (!op) return fail();
  if (event.kind === "reserve") {
    if (!keys(event, ["kind", "operationId", "groupId", "freshDigest"]) || !hex(event.freshDigest) || op.plan.groups[op.rows.length] !== event.groupId || op.rows.some(r => r.observation !== "expected") || [...ops.values()].some(other => other !== op && progress(other).status !== "complete")) return fail();
    op.rows.push({ groupId: event.groupId, freshDigest: event.freshDigest, observation: "uncertain", evidenceDigest: null });
  } else if (event.kind === "observe") {
    if (!keys(event, ["kind", "operationId", "groupId", "outcome", "evidenceDigest"]) || !hex(event.evidenceDigest) || (event.outcome !== "expected" && event.outcome !== "unchanged" && event.outcome !== "uncertain")) return fail();
    const row = op.rows.find(r => r.groupId === event.groupId);
    if (!row) return fail();
    row.observation = event.outcome; row.evidenceDigest = event.evidenceDigest;
  } else return fail();
}
async function directory(c: StoreConfig) {
  if (!hex(c.secret) || !uuid(c.storeId) || !isAbsolute(c.directory)) return fail();
  const info = await lstat(c.directory);
  if (!info.isDirectory() || info.isSymbolicLink()) return fail();
  return realpath(c.directory);
}
// Separately retained checkpoint inventory. Never create it on load or repair
// it from the potentially rolled-back primary copies.
async function checkpoint(c: StoreConfig, dir: string) {
  if (!c.checkpointDirectory) { if (c.productionStorage) return fail(); return null; }
  if (!isAbsolute(c.checkpointDirectory)) return fail();
  const info = await lstat(c.checkpointDirectory);
  if (!info.isDirectory() || info.isSymbolicLink()) return fail();
  const other = await realpath(c.checkpointDirectory);
  const outside = (from: string, to: string) => { const r = relative(from,to); return r === ".." || r.startsWith(`..${sep}`) || isAbsolute(r); };
  if (!outside(dir,other) || !outside(other,dir)) return fail();
  return other;
}
const checkpointName = "operations-checkpoint.jsonl";
async function bounded(file: string) {
  const info = await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || info.size <= 0 || info.size > MAX_BYTES) return fail();
  const bytes = await readFile(file);
  if (bytes.length !== info.size || bytes.length > MAX_BYTES) return fail();
  return bytes;
}
function line(c: StoreConfig, seq: number, prev: string, event: unknown) {
  const mac = signature(c, seq, prev, event);
  return { mac, bytes: Buffer.from(JSON.stringify({ seq, prev, event, mac }) + "\n") };
}
async function load(c: StoreConfig, dir: string) {
  const [a, b] = await Promise.all(names.map(name => bounded(join(dir, name))));
  if (!a.equals(b) || a[a.length - 1] !== 10) return fail();
  const anchor = await checkpoint(c,dir);
  if (anchor && !a.equals(await bounded(join(anchor,checkpointName)))) return fail();
  const lines = a.toString("utf8").slice(0, -1).split("\n");
  if (!lines.length || lines.length > MAX_EVENTS) return fail();
  const ops = new Map<string, Operation>();
  let prev = "0".repeat(64);
  for (let seq = 0; seq < lines.length; seq++) {
    const v: unknown = JSON.parse(lines[seq]);
    if (!keys(v, ["seq", "prev", "event", "mac"]) || v.seq !== seq || v.prev !== prev || !equalMac(v.mac, signature(c, seq, prev, v.event))) return fail();
    if (seq === 0) { if (!keys(v.event, ["kind"]) || v.event.kind !== "genesis") return fail(); }
    else replay(ops, v.event);
    prev = v.mac as string;
  }
  return { ops, prev, seq: lines.length, size: a.length, anchor };
}
async function write(file: string, bytes: Buffer, mode: "wx" | "r+", expectedSize = 0) {
  const handle = await open(file, mode, 0o600);
  try {
    if (mode === "wx") await handle.writeFile(bytes);
    else {
      const info = await handle.stat();
      if (!info.isFile() || info.size !== expectedSize) return fail();
      const result = await handle.write(bytes, 0, bytes.length, expectedSize);
      if (result.bytesWritten !== bytes.length) return fail();
    }
    await handle.sync();
  } finally { await handle.close(); }
}
// Explicit offline provisioning only: never initialize on a missing-store read.
// A half-created store is deliberately unusable; operator review is required.
export async function provisionBatchStore(c: StoreConfig) {
  const dir = await directory(c);
  const anchor = await checkpoint(c,dir);
  if (anchor && ((await readdir(dir)).length || (await readdir(anchor)).length)) return fail();
  const genesis = line(c, 0, "0".repeat(64), { kind: "genesis" }).bytes;
  for (const name of names) await write(join(dir, name), genesis, "wx");
  if (anchor) { await write(join(anchor,checkpointName),genesis,"wx"); await syncBatchDirectory(anchor); }
  if (c.productionStorage) await syncBatchDirectory(dir);
}
export function createBatchStore(config: StoreConfig) {
  const c = { ...config };
  async function append(owner: string, event: Event) {
    if (!hex(owner)) return fail();
    const dir = await directory(c);
    const lock = join(dir, "operations.lock");
    // A global exclusive writer is intentionally conservative. An abandoned
    // lock is never removed automatically. No transport occurs here.
    const handle = await open(lock, "wx", 0o600);
    let release = false;
    try {
      await handle.sync();
      if (c.productionStorage) await syncBatchDirectory(dir);
      const state = await load(c, dir);
      if (event.kind === "plan" ? event.plan.owner !== owner : state.ops.get(event.operationId)?.plan.owner !== owner) { release = true; return fail(); }
      try { replay(state.ops, event); } catch (error) { release = true; throw error; }
      const next = line(c, state.seq, state.prev, event).bytes;
      if (state.seq >= MAX_EVENTS || state.size + next.length > MAX_BYTES) return fail();
      for (const name of names) await write(join(dir, name), next, "r+", state.size);
      // All three durable append acknowledgements precede returning to the
      // engine. Interrupted/mismatched copies block, never auto-repair.
      if (state.anchor) await write(join(state.anchor,checkpointName),next,"r+",state.size);
      release = true;
    } finally {
      await handle.close();
      if (release) { await unlink(lock); if (c.productionStorage) await syncBatchDirectory(dir); }
    }
  }
  return {
    // Called under the engine's exclusive execution lock, before any plan
    // file or reservation. Simulate the entire ordered operation against the
    // signed inventory. Reserve worst-case bytes in the budget, not on disk.
    // External disk use may still change; failed I/O remains fail-closed.
    operationFits: async (owner: string, plan: BatchStorePlan, resumeAt?: number) => {
      if (!hex(owner) || plan.owner !== owner || !planValid(plan)) return fail();
      const dir = await directory(c), state = await load(c, dir);
      // An internal lower ceiling may tighten the budget (including tests),
      // never increase the production ceiling or be supplied by a browser.
      const ceiling = c.maxEvidenceBytes ?? MAX_PRODUCTION_STORE_BYTES;
      if (!Number.isSafeInteger(ceiling) || ceiling <= 0 || ceiling > MAX_PRODUCTION_STORE_BYTES) return fail();
      const events: Event[] = [];
      if (resumeAt === undefined) events.push({kind:"plan",plan});
      else {
        const existing = state.ops.get(plan.operationId);
        if (!existing || JSON.stringify(existing.plan) !== JSON.stringify(plan) ||
            existing.rows.length !== resumeAt || progress(existing).status !== "fresh-review-required") return fail();
      }
      const remaining = plan.groups.slice(resumeAt ?? 0);
      for (const groupId of remaining) {
        events.push({kind:"reserve",operationId:plan.operationId,groupId,freshDigest:"0".repeat(64)},
          {kind:"observe",operationId:plan.operationId,groupId,outcome:"expected",evidenceDigest:"0".repeat(64)});
      }
      let size=state.size, seq=state.seq, prev=state.prev;
      for (const event of events) {
        replay(state.ops,event);
        // "uncertain" and "unchanged" are one byte longer than "expected".
        const next=line(c,seq++,prev,event); prev=next.mac;
        size+=next.bytes.length+(event.kind==="observe"?1:0);
      }
      if (size>MAX_BYTES || seq>MAX_EVENTS) return false;
      const extra = (1+2*remaining.length)*MAX_BATCH_EVIDENCE_BYTES + 2*(size-state.size);
      let used=0;
      for (const name of await readdir(dir)) {
        const info=await lstat(join(dir,name));
        if (!info.isFile() || info.isSymbolicLink()) return fail();
        used+=info.size;
        if (used+extra>ceiling) return false;
      }
      const disk=await statfs(dir,{bigint:true});
      const anchorExtra = state.anchor ? size-state.size : 0;
      if (disk.bavail*disk.bsize<BigInt(extra+anchorExtra+DISK_HEADROOM)) return false;
      if (state.anchor) {
        const anchorDisk = await statfs(state.anchor,{bigint:true});
        if (anchorDisk.bavail*anchorDisk.bsize<BigInt(anchorExtra+DISK_HEADROOM)) return false;
      }
      return true;
    },
    register: (owner: string, plan: BatchStorePlan) => append(owner, { kind: "plan", plan: structuredClone(plan) }),
    reserve: (owner: string, operationId: string, groupId: string, freshDigest: string) => append(owner, { kind: "reserve", operationId, groupId, freshDigest }),
    observe: (owner: string, operationId: string, groupId: string, outcome: BatchObservation, evidenceDigest: string) => append(owner, { kind: "observe", operationId, groupId, outcome, evidenceDigest }),
    list: async (owner: string, accountId: string) => {
      if (!hex(owner) || !id(accountId)) return fail();
      const state = await load(c, await directory(c));
      return [...state.ops.values()].filter(op => op.plan.owner === owner && op.plan.accountId === accountId).reverse().map(op => ({ operationId: op.plan.operationId, direction: op.plan.direction, originalApply: op.plan.originalApply, status: progress(op).status }));
    },
    // Reading while a writer is active can fail closed, never return a
    // fabricated empty inventory. This snapshot is not a send permission.
    read: async (owner: string, operationId: string) => {
      if (!hex(owner) || !uuid(operationId)) return fail();
      const state = await load(c, await directory(c));
      const op = state.ops.get(operationId);
      if (!op || op.plan.owner !== owner) return fail();
      return { ...op, progress: progress(op) };
    },
  };
}
