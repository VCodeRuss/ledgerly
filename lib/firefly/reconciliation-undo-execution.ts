import { createHash, createHmac, randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { ExecutionRecord, Observation, Candidate } from "./reconciliation-execution";
import type { FlagReview } from "./reconciliation-preflight-api";
import { planRecordedUndo, observedUndoOutcome, type UndoPlan } from "./reconciliation-undo-plan";
import { samePreflightData, sameStatementPreview, sameUndatedEndpoints } from "./reconciliation-preflight";
import { mapTransaction } from "./mappers";
import { shiftDay } from "./calendar-date";
import { reserveFlagOperation } from "./reconciliation-journal";
import type { reconciliationTestScope } from "./reconciliation-test-gate";

type Plan = Extract<UndoPlan, { status: "candidate" }>;
type Scope = NonNullable<ReturnType<typeof reconciliationTestScope>>;
type Context = { scope: Scope; binding: string; secret: string; digest: string; observe: (review: FlagReview) => Promise<Observation>; send: (candidate: Candidate) => Promise<number> };
type Pending = { binding: string; digest: string; expires: number; plan: Plan };
const pending = new Map<string, Pending>();
const result = (status: "not-submitted" | "uncertain" | "undone" | "rejected-unchanged") => ({ status });
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const signature = (ctx: Context, plan: Plan) => createHmac("sha256", Buffer.from(ctx.secret, "hex")).update(JSON.stringify(["undo-v1", ctx.binding, ctx.digest, plan])).digest("hex");
const exists = (file: string) => stat(file).then(() => true, (e: NodeJS.ErrnoException) => { if (e.code === "ENOENT") return false; throw e; });
async function boundedRead(file: string) {
  const info = await stat(file);
  if (!info.isFile() || info.size > 1024 * 1024 || info.size === 0) throw new Error("Invalid reservation");
  const bytes = await readFile(file);
  if (bytes.length !== info.size) throw new Error("Changed reservation");
  return bytes;
}
/** The old reservation is not content-signed. Require an independently approved
 * digest of the exact original bytes, plus the existing session binding. The
 * live harness must establish provenance and verified apply evidence BEFORE
 * enabling this gate. A digest of arbitrary current bytes is not proof. */
async function original(ctx: Context): Promise<ExecutionRecord> {
  const s = ctx.scope;
  const bytes = await boundedRead(join(s.directory, `flag-${s.group}.json`));
  if (sha(bytes) !== ctx.digest) throw new Error("Untrusted apply record");
  const saved = JSON.parse(bytes.toString("utf8"));
  const r: ExecutionRecord = saved.record;
  if (saved.binding !== ctx.binding || r.review.request.accountId !== s.account || r.review.request.selectedJournalIds[0] !== s.journal || r.review.detail.id !== s.group || r.candidate.groupId !== s.group || r.candidate.journalId !== s.journal || r.review.detail.attributes.user !== s.user || typeof r.review.detail.attributes.group_title !== "string" || !r.review.detail.attributes.group_title.startsWith(s.prefix) || r.review.endpoints.length !== 2 || !r.review.endpoints.every(e => typeof e.attributes.name === "string" && e.attributes.name.startsWith(s.prefix))) throw new Error("Scope mismatch");
  // Recheck the shape of the retained evidence, not merely its checksum.
  const { before, review } = r;
  const statement = before.statement;
  if (statement.account.id !== s.account || statement.account.type !== "asset" || statement.account.active !== true || statement.account.currency.code !== "PHP" || statement.account.currency.decimalPlaces !== 2 || statement.activity.accountId !== s.account || !samePreflightData(statement.range, review.request.range) || !samePreflightData(statement.activity.range, statement.range) || statement.today !== review.request.today || statement.opening?.accountId !== s.account || statement.opening.currencyCode !== "PHP" || statement.opening.day !== shiftDay(statement.range.start, -1) || typeof statement.opening.amount !== "string" || !/^0+(?:\.0+)?$/.test(statement.opening.amount)) throw new Error("Invalid statement evidence");
  if (statement.activity.groups.length !== 1 || !samePreflightData(statement.activity.groups[0], mapTransaction({ type: "transactions", ...before.detail }))) throw new Error("Inconsistent group evidence");
  const rows = r.candidate.body.transactions;
  if (!rows || rows.length !== 2 || before.endpoints.length !== 2 || !before.endpoints.every((e, i) => e.id === (i === 0 ? rows[0].source_id : rows[0].destination_id) && e.attributes.type === "asset" && e.attributes.active === true && e.attributes.object_has_currency_setting === true && e.attributes.currency_id === rows[0].currency_id && e.attributes.currency_code === "PHP" && e.attributes.currency_decimal_places === 2)) throw new Error("Invalid endpoint evidence");
  if (before.dated.length !== 4 || !before.endpoints.every(e => [statement.opening!.day, statement.range.end].every(date => before.dated.filter(d => d.id === e.id && d.date === date && d.currency === "PHP" && typeof d.amount === "string" && /^-?\d+(?:\.\d+)?$/.test(d.amount)).length === 1))) throw new Error("Invalid dated evidence");
  return r;
}
function samePlan(a: Plan, b: Plan) {
  return samePreflightData(a.candidate, b.candidate) && samePreflightData(a.before.detail, b.before.detail) && sameStatementPreview(a.before.statement, b.before.statement) && sameUndatedEndpoints(a.before.endpoints, b.before.endpoints) && samePreflightData(a.before.dated, b.before.dated) && samePreflightData(a.before.associations, b.before.associations);
}
/** Called only inside the existing authenticated disposable route and its
 * per-group lock. Every confirm consumes a server-owned review; exclusive
 * creation is the cross-process guard. Recovery never reaches send. */
export async function handleRecordedUndo(input: Record<string, unknown>, ctx: Context) {
  const file = join(ctx.scope.directory, `undo-${ctx.scope.group}.json`);
  try {
    if (input.accountId !== ctx.scope.account) return result("not-submitted");
    const reserved = await exists(file);
    if (input.action === "undo-recover" && !reserved) return result("not-submitted");
    if (reserved && input.action !== "undo-recover") return result("uncertain");
    if (input.action === "undo-cancel") {
      if (typeof input.reviewId === "string" && pending.get(input.reviewId)?.binding === ctx.binding) pending.delete(input.reviewId);
      return result("not-submitted");
    }
    let prior: Pending | undefined;
    if (input.action === "undo-confirm") {
      if (input.confirmed !== true || typeof input.reviewId !== "string") return result("not-submitted");
      prior = pending.get(input.reviewId);
      if (!prior || prior.binding !== ctx.binding || prior.digest !== ctx.digest || prior.expires < Date.now()) return result("not-submitted");
      pending.delete(input.reviewId);
    }
    const record = await original(ctx);
    if (input.action === "undo-recover") {
      const saved = JSON.parse((await boundedRead(file)).toString("utf8"));
      const plan: Plan = saved.plan;
      if (saved.signature !== signature(ctx, plan)) return result("uncertain");
      const derived = planRecordedUndo(record, plan.before);
      if (derived.status !== "candidate" || !samePlan(derived, plan)) return result("uncertain");
      return result(observedUndoOutcome(plan, await ctx.observe(record.review)) === "undone" ? "undone" : "uncertain");
    }
    if (input.action !== "undo-review" && input.action !== "undo-confirm") return result("not-submitted");
    const plan = planRecordedUndo(record, await ctx.observe(record.review));
    if (plan.status !== "candidate") return result("not-submitted");
    if (input.action === "undo-review") {
      for (const [id, value] of pending) if (value.expires < Date.now() || value.binding === ctx.binding) pending.delete(id);
      if (pending.size >= 16) return result("not-submitted");
      const reviewId = randomUUID();
      pending.set(reviewId, { binding: ctx.binding, digest: ctx.digest, expires: Date.now() + 5 * 60_000, plan });
      return { status: "review" as const, reviewId, groupId: ctx.scope.group, title: plan.candidate.body.group_title, range: record.review.request.range, rows: plan.candidate.body.transactions?.map(row => ({ journalId: row.transaction_journal_id, amount: row.amount, date: row.date, description: row.description, source: record.review.endpoints[0].attributes.name, destination: record.review.endpoints[1].attributes.name, selected: row.transaction_journal_id === ctx.scope.journal })) };
    }
    if (!prior || !samePlan(prior.plan, plan)) return result("not-submitted");
    // A second full observation brackets confirmation. No external-client lock
    // or compare-and-swap exists in the pinned REST contract.
    const final = planRecordedUndo(record, await ctx.observe(record.review));
    if (final.status !== "candidate" || !samePlan(plan, final)) return result("not-submitted");
    await original(ctx); // exact retained bytes still trusted before reservation
    await reserveFlagOperation(file, { plan: final, signature: signature(ctx, final) });
    let status: number | null = null;
    try { status = await ctx.send(final.candidate); } catch { /* read back only */ }
    const outcome = observedUndoOutcome(final, await ctx.observe(record.review));
    if (outcome === "undone") return result("undone");
    if (outcome === "unchanged" && status !== null && status >= 400 && status < 500) return result("rejected-unchanged");
    return result("uncertain");
  } catch { return result("uncertain"); }
}
