import type { FlagReview } from "./reconciliation-preflight-api";
import type { FlagPlan } from "./reconciliation-flag-plan";
import type { observeFlagReview } from "./reconciliation-preflight-api";
import { samePreflightData, sameUndatedEndpoints, sameStatementPreview } from "./reconciliation-preflight";

export type Observation = Awaited<ReturnType<typeof observeFlagReview>>;
export type Candidate = Extract<FlagPlan, { status: "candidate" }>;
export type ExecutionRecord = { review: FlagReview; before: Observation; candidate: Candidate };
export type ExecutionStatus = "applied" | "rejected-unchanged" | "uncertain" | "not-submitted";

/** Only the selected flag and the group update timestamp may differ. All
 * scoped mapped activity, full raw group, both endpoints, associations and
 * dated balances must match the expected post-state. No tolerance for amounts. */
export function observedOutcome(record: ExecutionRecord, after: Observation): "applied" | "unchanged" | "uncertain" {
  const before = record.before;
  const timestamp = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v));
  if (!timestamp(before.detail.attributes.updated_at) || !timestamp(after.detail.attributes.updated_at)) return "uncertain";
  const expected = structuredClone(before);
  const rows = expected.detail.attributes.transactions;
  if (!Array.isArray(rows)) return "uncertain";
  const row = rows.find(r => r.transaction_journal_id === record.candidate.journalId);
  if (!row || row.reconciled !== false) return "uncertain";
  row.reconciled = true;
  expected.statement.activity.groups = expected.statement.activity.groups.map(group => ({ ...group, splits: group.splits.map(split => split.journalId === record.candidate.journalId ? { ...split, reconciled: true } : split) }));
  const normalize = (o: Observation) => {
    const copy = structuredClone(o);
    delete copy.detail.attributes.updated_at;
    return copy;
  };
  const matches = (o: Observation) => {
    const a = normalize(o), b = normalize(after);
    return sameStatementPreview(a.statement, b.statement) && samePreflightData(a.detail, b.detail) && sameUndatedEndpoints(a.endpoints, b.endpoints) && samePreflightData(a.dated, b.dated) && samePreflightData(a.associations, b.associations);
  };
  if (matches(expected)) return "applied";
  if (matches(before)) return "unchanged";
  return "uncertain";
}

/** Claim must durably reserve the one allowed submission BEFORE transport.
 * A failed or ambiguous claim must never call the transport. No retries, even
 * if a subsequent read appears unchanged. Recovery is a separate GET-only read. */
export async function executeFlagOnce(record: ExecutionRecord, ports: { claim: (record: ExecutionRecord) => Promise<boolean>; send: (candidate: Candidate) => Promise<number>; observe: () => Promise<Observation> }): Promise<ExecutionStatus> {
  try { if (!await ports.claim(record)) return "not-submitted"; }
  catch { return "not-submitted"; }
  let status: number | null = null;
  try { status = await ports.send(record.candidate); } catch { /* ambiguous, read back only */ }
  try {
    const result = observedOutcome(record, await ports.observe());
    if (result === "applied") return "applied";
    if (result === "unchanged" && status !== null && status >= 400 && status < 500) return "rejected-unchanged";
  } catch { /* any missing evidence is uncertain */ }
  return "uncertain";
}
