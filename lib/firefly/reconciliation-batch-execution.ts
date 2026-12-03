import { createHash, randomUUID } from "node:crypto";
import { lstat, open, readFile, readdir, realpath, unlink } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { validDay } from "./calendar-date";
import { createBatchStore, MAX_BATCH_EVIDENCE_BYTES, syncBatchDirectory, type BatchStorePlan } from "./reconciliation-batch-store";
import { planExpandedStatement, planExpandedRecordedUndo, planMinimalReconciliationWireBody, type ExpandedRequest, type ExpandedSnapshot, type GeometryCandidate } from "./reconciliation-expanded-plan";
import { sameBatchSnapshot } from "./reconciliation-batch-snapshot";
import type { BatchObservation } from "./reconciliation-batch-progress";

// Execution boundary. Owner, preview, and independently complete reads MUST
// originate server-side. The minimum wire adapter is separate from legacy test transports.
type Config = Parameters<typeof createBatchStore>[0];
type MinimalWire = Extract<ReturnType<typeof planMinimalReconciliationWireBody>, { status: "candidate" }>["body"];
type Adapter = { read: (owner: string, request: ExpandedRequest) => Promise<ExpandedSnapshot> } & (
  { send: (owner: string, candidate: GeometryCandidate) => Promise<void>; sendMinimal?: never; canSend?: never } |
  { sendMinimal: (owner: string, groupId: string, body: MinimalWire) => Promise<void>; canSend: () => boolean; send?: never }
);
type Review = { operationId: string; owner: string; direction: "apply" | "undo"; originalApply: string | null; request: ExpandedRequest; before: ExpandedSnapshot; candidates: GeometryCandidate[] };
type RawGroup = { id: string; attributes: { updated_at: string; transactions: { transaction_journal_id: string; reconciled: boolean }[] } };
const fail = (): never => { throw new Error("Reconciliation execution blocked"); };
const MAX_BYTES = MAX_BATCH_EVIDENCE_BYTES;
const MAX_REVIEWS = 32;
const TTL = 5 * 60 * 1000;
const ownerValid = (s: string) => /^[a-f0-9]{64}$/.test(s);
const uuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s);
function canonical(v: unknown): unknown {
  if (v === null || typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) return v;
  if (Array.isArray(v)) return Array.from(v, canonical);
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    const obj = v as Record<string, unknown>;
    return Object.fromEntries(Object.keys(obj).sort().map(k => [k, canonical(obj[k])]));
  }
  return fail();
}
function bytes(v: unknown) {
  const b = Buffer.from(JSON.stringify(canonical(v)));
  if (b.length > MAX_BYTES) return fail();
  return b;
}
const digest = (v: unknown) => createHash("sha256").update(bytes(v)).digest("hex");
const same = (a: unknown, b: unknown) => bytes(a).equals(bytes(b));
const group = (s: ExpandedSnapshot, id: string): RawGroup => {
  const matches = (s.groups as RawGroup[]).filter(g => g.id === id);
  return matches.length === 1 ? matches[0] : fail();
};
const association = (s: ExpandedSnapshot, id: string) => {
  const matches = s.associations.filter(a => a.groupId === id);
  return matches.length === 1 ? matches[0] : fail();
};
function timestamp(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(v) && validDay(v.slice(0, 10)) && Number.isFinite(Date.parse(v));
}
// Compare every field of the complete read, permitting only the chosen flag
// transitions and a valid nondecreasing timestamp on the affected group.
export function compareBatchStep(before: ExpandedSnapshot, after: ExpandedSnapshot, c: GeometryCandidate, direction: Review["direction"]): BatchObservation {
  try {
    if (before.complete !== true || after.complete !== true || !c.journalIds.length) return "uncertain";
    const expected = structuredClone(before);
    const g = group(expected, c.groupId), fresh = group(after, c.groupId);
    const target = direction === "apply";
    if (!timestamp(g.attributes.updated_at) || !timestamp(fresh.attributes.updated_at) || Date.parse(fresh.attributes.updated_at) < Date.parse(g.attributes.updated_at)) return "uncertain";
    for (const id of c.journalIds) {
      const rows = g.attributes.transactions.filter(r => r.transaction_journal_id === id);
      if (rows.length !== 1 || rows[0].reconciled !== !target) return "uncertain";
      rows[0].reconciled = target;
    }
    g.attributes.updated_at = fresh.attributes.updated_at;
    if (sameBatchSnapshot(expected, after)) return "expected";
    return sameBatchSnapshot(before, after) ? "unchanged" : "uncertain";
  } catch { return "uncertain"; }
}
async function save(path: string, value: unknown) {
  const b = bytes(value), handle = await open(path, "wx", 0o600);
  try { await handle.writeFile(b); await handle.sync(); } finally { await handle.close(); }
}
async function load<T>(path: string, expected: string): Promise<T> {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES || stat.size < 1) return fail();
  const b = await readFile(path);
  if (b.length !== stat.size || createHash("sha256").update(b).digest("hex") !== expected) return fail();
  return JSON.parse(b.toString("utf8")) as T;
}
export function createBatchExecution(config: Config, adapter: Adapter) {
  const c = { ...config }, store = createBatchStore(c);
  const minimal = adapter.sendMinimal;
  const legacy = adapter.send;
  const canSend = adapter.canSend;
  if (typeof minimal === "function" ? legacy !== undefined || typeof canSend !== "function" : typeof legacy !== "function" || minimal !== undefined || canSend !== undefined) return fail();
  type Continuation = { start: number; snapshot: ExpandedSnapshot };
  const reviews = new Map<string, { review: Review; expires: number; continuation?: Continuation }>();
  async function dir() {
    if (!isAbsolute(c.directory)) return fail();
    const info = await lstat(c.directory);
    if (!info.isDirectory() || info.isSymbolicLink()) return fail();
    return realpath(c.directory);
  }
  const file = (d: string, op: string, suffix: string) => uuid(op) ? join(d, `batch-${op}-${suffix}.json`) : fail();
  async function locked<T>(fn: (d: string) => Promise<T>): Promise<T> {
    const d = await dir(), lock = join(d, "execution.lock"), handle = await open(lock, "wx", 0o600);
    let release = false;
    try { await handle.sync(); if (c.productionStorage) await syncBatchDirectory(d); const result = await fn(d); release = true; return result; }
    finally { await handle.close(); if (release) { await unlink(lock); if (c.productionStorage) await syncBatchDirectory(d); } }
  }
  async function read(owner: string, request: ExpandedRequest) {
    if (!ownerValid(owner)) return fail();
    const value = structuredClone(await adapter.read(owner, structuredClone(request)));
    bytes(value); if (value.complete !== true) return fail(); return value;
  }
  function issue(r: Review, continuation?: Continuation) {
    for (const [id, value] of reviews) if (value.expires <= Date.now()) reviews.delete(id);
    if (reviews.size >= MAX_REVIEWS) return fail();
    // Known null-title normalization is not permitted in this executor.
    if (!r.candidates.length || r.candidates.some(x => x.body.group_title === null)) return fail();
    bytes(r);
    if (continuation) bytes(continuation);
    const token = randomUUID(); reviews.set(token, { review: structuredClone(r), expires: Date.now() + TTL, continuation: structuredClone(continuation) });
    return { token, operationId: r.operationId, ...(continuation ? { continuation: true } : {}), groups: r.candidates.slice(continuation?.start ?? 0).map(x => ({ groupId: x.groupId, journalIds: [...x.journalIds], title: x.body.group_title, rows: (x.body.transactions ?? []).map(row => ({ journalId: row.transaction_journal_id, description: row.description, date: row.date, amount: row.amount, sourceId: row.source_id, destinationId: row.destination_id, selected: x.journalIds.includes(row.transaction_journal_id ?? ""), reconciled: row.reconciled })) })), direction: r.direction, accountId: r.request.accountId, range: r.request.range, statementEndingBalance: r.request.statementEndingBalance, currency: r.before.closing.currencyCode, opening: r.before.opening.amount, closing: r.before.closing.amount };
  }
  function index(r: Review): BatchStorePlan {
    return { operationId: r.operationId, owner: r.owner, accountId: r.request.accountId, direction: r.direction, originalApply: r.originalApply, groups: r.candidates.map(x => x.groupId), endpoints: r.before.endpoints.map(e => e.id), reviewDigest: digest(r), candidateDigests: r.candidates.map(digest) };
  }
  async function recorded(d: string, owner: string, op: string) {
    const state = await store.read(owner, op);
    const r = await load<Review>(file(d, op, "plan"), state.plan.reviewDigest);
    if (!same(index(r), state.plan)) return fail();
    let last = r.before;
    // Verify the complete signed prefix and its immutable raw evidence.
    for (let i = 0; i < state.rows.length; i++) {
      const row = state.rows[i], candidate = r.candidates[i];
      if (row.groupId !== candidate.groupId) return fail();
      const reservedBefore = await load<ExpandedSnapshot>(file(d, op, `before-${i}`), row.freshDigest);
      if (!sameBatchSnapshot(last, reservedBefore)) return fail();
      if (row.evidenceDigest) {
        const after = await load<ExpandedSnapshot>(file(d, op, `after-${i}`), row.evidenceDigest);
        if (compareBatchStep(reservedBefore, after, candidate, r.direction) !== row.observation) return fail();
        if (row.observation === "expected") { last = after; continue; }
      }
      if (row.observation === "expected" || i !== state.rows.length - 1) return fail();
      return { state, r, last, verified: false };
    }
    return { state, r, last, verified: state.progress.status === "complete" };
  }
  const lockNames = ["ledgerly-mutation.lock", "execution.lock", "operations.lock"];
  async function existingLocks(d: string) {
    const names = await readdir(d);
    return lockNames.filter(name => names.includes(name));
  }
  async function orphanedSuffix(d: string, operationId: string, start: number, count: number) {
    const files = await readdir(d);
    return Array.from({length:count}, (_,i) => start+i).some(i =>
      ["before", "after"].some(kind => files.includes(`batch-${operationId}-${kind}-${i}.json`)));
  }
  // Authenticate the entire original plan and every reserved observation. A
  // new review may cover ONLY the never-reserved suffix of the same operation.
  // No inference from a read-only observation of an uncertain reservation.
  async function remainingReview(d: string, owner: string, operationId: string) {
    if (!minimal || !c.productionStorage || !canSend?.()) return fail();
    const { state, r, last } = await recorded(d, owner, operationId);
    const start = state.rows.length, suffix = r.candidates.slice(start);
    if (state.progress.status !== "fresh-review-required" || !suffix.length ||
        !same(state.progress.remaining, suffix.map(x => x.groupId))) return fail();
    const fresh = await read(owner, r.request);
    if (!sameBatchSnapshot(last, fresh)) return fail();
    if (r.direction === "apply") {
      const request = { ...r.request, selectedJournalIds: suffix.flatMap(x => x.journalIds) };
      const plan = planExpandedStatement(last, fresh, request);
      if (plan.status !== "candidate" || !same(plan.groups, suffix)) return fail();
    } else {
      if (!r.originalApply) return fail();
      const prior = await recorded(d, owner, r.originalApply);
      if (!prior.verified || prior.r.direction !== "apply" || !sameBatchSnapshot(prior.last, r.before)) return fail();
      for (const candidate of suffix) {
        const original = prior.r.candidates.find(x => x.groupId === candidate.groupId);
        if (!original) return fail();
        const result = planExpandedRecordedUndo(group(prior.r.before, candidate.groupId), original,
          group(fresh, candidate.groupId), association(prior.r.before, candidate.groupId), association(fresh, candidate.groupId));
        if (result.status !== "candidate" || !same(result, candidate)) return fail();
      }
    }
    // A crash after saving raw evidence but before reservation is ambiguous for
    // filesystem recovery. Never overwrite an orphan or infer permission.
    if (await orphanedSuffix(d, operationId, start, suffix.length)) return fail();
    return { r, start, fresh };
  }
  return {
    reviewRemaining: async (owner: string, operationId: string) => {
      const d = await dir();
      if ((await existingLocks(d)).length) return fail();
      const { r, start, fresh } = await remainingReview(d, owner, operationId);
      return issue(r, { start, snapshot: fresh });
    },
    cancel: (owner: string, token: string) => {
      const entry = reviews.get(token);
      if (!entry || entry.review.owner !== owner) return fail();
      reviews.delete(token);
    },
    reviewApply: async (owner: string, preview: ExpandedSnapshot, request: ExpandedRequest) => {
      const before = structuredClone(preview), req = structuredClone(request), fresh = await read(owner, req);
      const plan = planExpandedStatement(before, fresh, req);
      if (plan.status !== "candidate") return fail();
      return issue({ operationId: randomUUID(), owner, direction: "apply", originalApply: null, request: req, before: fresh, candidates: plan.groups });
    },
    reviewUndo: async (owner: string, originalApply: string) => {
      const { r, last, verified } = await recorded(await dir(), owner, originalApply);
      if (!verified || r.direction !== "apply") return fail();
      const fresh = await read(owner, r.request);
      if (!sameBatchSnapshot(last, fresh)) return fail();
      const candidates = r.candidates.map(x => {
        const result = planExpandedRecordedUndo(group(r.before, x.groupId), x, group(fresh, x.groupId), association(r.before, x.groupId), association(fresh, x.groupId));
        return result.status === "candidate" ? result : fail();
      });
      return issue({ operationId: randomUUID(), owner, direction: "undo", originalApply, request: r.request, before: fresh, candidates });
    },
    confirm: async (owner: string, token: string) => {
      const entry = reviews.get(token);
      if (!entry || entry.review.owner !== owner || entry.expires <= Date.now()) return fail();
      reviews.delete(token); // single-use even if lock/preflight fails
      const r = entry.review, continuation = entry.continuation;
      if (minimal && !canSend?.()) return { status: "not-enabled" as const, operationId: r.operationId };
      return locked(async d => {
        let last = await read(owner, r.request).catch(() => null);
        if (!last || !sameBatchSnapshot(last, continuation?.snapshot ?? r.before)) return { status: "stale" as const, operationId: r.operationId };
        if (continuation) {
          const next = await remainingReview(d, owner, r.operationId).catch(() => null);
          if (!next || next.start !== continuation.start || !same(next.r, r) || !sameBatchSnapshot(next.fresh, last)) return { status: "stale" as const, operationId: r.operationId };
          last = next.fresh;
        }
        // For a minimal Undo, authenticate the original signed Apply again under
        // the execution lock. A reviewed inverse is not authority if the original
        // record has been lost or changed since review.
        let original = r;
        if (minimal && r.direction === "undo") {
          if (!r.originalApply) return fail();
          const prior = await recorded(d, owner, r.originalApply);
          if (!prior.verified || prior.r.direction !== "apply" || !sameBatchSnapshot(prior.last, r.before)) return fail();
          original = prior.r;
        }
        if (minimal && !canSend?.()) return { status: "not-enabled" as const, operationId: r.operationId };
        // Reject an operation that cannot fit before creating any raw evidence
        // or submitting any financial request. Legacy disposable evidence stays
        // on its original storage contract.
        const plan = index(r);
        if (c.productionStorage && !await store.operationFits(owner, plan, continuation?.start)) return { status: "blocked" as const, operationId: r.operationId };
        if (!continuation) {
          await save(file(d, r.operationId, "plan"), r);
          if (c.productionStorage) await syncBatchDirectory(d);
          await store.register(owner, plan);
        }
        for (let i = continuation?.start ?? 0; i < r.candidates.length; i++) {
          const candidate = r.candidates[i];
          const fresh = await read(owner, r.request).catch(() => null);
          if (!fresh || !sameBatchSnapshot(fresh, last)) return { status: "stopped" as const, operationId: r.operationId };
          const wire = minimal ? (() => {
            const matches = original.candidates.filter(x => x.groupId === candidate.groupId);
            if (matches.length !== 1) return fail();
            const result = planMinimalReconciliationWireBody({ direction: r.direction,
              before: group(original.before, candidate.groupId), fresh: group(fresh, candidate.groupId),
              originalApply: matches[0], reviewed: candidate,
              originalAssociations: association(original.before, candidate.groupId), freshAssociations: association(fresh, candidate.groupId) });
            if (result.status !== "candidate") return fail();
            return result.body;
          })() : null;
          if (minimal && !canSend?.()) return { status: "stopped" as const, operationId: r.operationId };
          // Save the exact fresh read before reserving its digest. A crash or
          // missing evidence remains blocking; never substitute a normalized hash.
          await save(file(d, r.operationId, `before-${i}`), fresh);
          if (c.productionStorage) await syncBatchDirectory(d);
          await store.reserve(owner, r.operationId, candidate.groupId, digest(fresh));
          let transportFailed = false;
          try {
            if (minimal && wire) await minimal(owner, candidate.groupId, structuredClone(wire));
            else if (legacy) await legacy(owner, structuredClone(candidate));
            else return fail();
          } catch { transportFailed = true; }
          const after = await read(owner, r.request).catch(() => null);
          if (!after) return { status: "stopped" as const, operationId: r.operationId };
          const outcome = compareBatchStep(fresh, after, candidate, r.direction);
          await save(file(d, r.operationId, `after-${i}`), after);
          if (c.productionStorage) await syncBatchDirectory(d);
          await store.observe(owner, r.operationId, candidate.groupId, outcome, digest(after));
          if (outcome !== "expected" || transportFailed) return { status: "stopped" as const, operationId: r.operationId };
          last = after;
        }
        return { status: "complete" as const, operationId: r.operationId };
      });
    },
    // Read-only diagnosis. Never updates reservations or returns send permission.
    recover: async (owner: string, operationId: string) => {
      const { state, r, last, verified } = await recorded(await dir(), owner, operationId);
      const fresh = await read(owner, r.request).catch(() => null);
      const tail = state.rows.at(-1);
      const unresolved = tail && tail.observation !== "expected";
      const lastReservedObservation = unresolved && fresh ? compareBatchStep(last, fresh, r.candidates[state.rows.length - 1], r.direction) : null;
      // Advisory only: a concurrent writer or external Firefly client can
      // change state during or after this read. Never grants a send permission.
      const matches = fresh !== null && sameBatchSnapshot(last, fresh);
      const locks = c.productionStorage ? await existingLocks(await dir()) : [];
      const eligible = c.productionStorage && matches && state.progress.status === "fresh-review-required" && locks.length === 0;
      const orphaned = eligible ? await orphanedSuffix(await dir(), operationId, state.rows.length, r.candidates.length-state.rows.length) : false;
      return { progress: state.progress, snapshotMatchesVerifiedPrefix: matches, completeAndCurrent: verified && matches, lastReservedObservation,
        ...(c.productionStorage ? { locks, canReviewRemaining: !!eligible && !orphaned, orphanedEvidence: orphaned } : {}) };
    },
  };
}
