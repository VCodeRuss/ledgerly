import { planReconciliationFlag } from "./reconciliation-flag-plan";
import { observedOutcome, type Candidate, type ExecutionRecord, type Observation } from "./reconciliation-execution";
import { samePreflightData, sameStatementPreview, sameUndatedEndpoints, validFlagRequest } from "./reconciliation-preflight";

export type UndoPlan = { status: "blocked" } | { status: "candidate"; candidate: Candidate; before: Observation };
const blocked = (): UndoPlan => ({ status: "blocked" });

/** Offline candidate only. The future server caller must establish record
 * provenance, authenticated scope and independent complete fresh observations.
 * This function neither trusts browser records nor authorizes/sends a PUT. */
export function planRecordedUndo(saved: ExecutionRecord, fresh: Observation): UndoPlan {
  try {
    const { review, before, candidate } = saved;
    if (!validFlagRequest(review.request) || review.request.selectedJournalIds[0] !== candidate.journalId || review.detail.id !== candidate.groupId) return blocked();
    if (!sameStatementPreview(review.statement, before.statement) || !samePreflightData(review.detail, before.detail) || !sameUndatedEndpoints(review.endpoints, before.endpoints) || !samePreflightData(review.associations, before.associations)) return blocked();
    const original = planReconciliationFlag(before.detail, before.detail, candidate.journalId, before.associations);
    if (original.status !== "candidate" || !samePreflightData(original, candidate)) return blocked();
    const rows = original.body.transactions;
    if (!rows || rows.length !== 2 || !rows.every(s => s.source_id === review.request.accountId || s.destination_id === review.request.accountId)) return blocked();
    if (before.statement.activity.complete !== true || before.statement.activity.groups.length !== 1 || before.statement.activity.groups[0].id !== candidate.groupId || before.statement.activity.groups[0].splits.length !== 2 || before.statement.activity.groups[0].splits.some(s => s.reconciled !== false) || !before.statement.activity.groups[0].splits.some(s => s.journalId === candidate.journalId)) return blocked();
    if (before.endpoints.length !== 2 || before.endpoints[0].id !== rows[0].source_id || before.endpoints[1].id !== rows[0].destination_id || before.dated.length !== 4) return blocked();
    if (observedOutcome(saved, fresh) !== "applied") return blocked();
    return { status: "candidate", before: structuredClone(fresh), candidate: { ...original, body: { ...original.body, transactions: rows.map(row => ({ ...row, reconciled: false })) } } };
  } catch { return blocked(); }
}

/** Readback for a single reverse transition. Use the same narrow comparison boundaries as the forward
 * classifier. This is
 * a classifier, not a recovery or execution route. */
export function observedUndoOutcome(plan: Extract<UndoPlan, { status: "candidate" }>, after: Observation): "undone" | "unchanged" | "uncertain" {
  try {
    const { before, candidate } = plan;
    const selected = before.detail.attributes.transactions;
    if (!Array.isArray(selected) || selected.filter(r => r.transaction_journal_id === candidate.journalId && r.reconciled === true).length !== 1) return "uncertain";
    const normalize = (o: Observation) => { const c = structuredClone(o); delete c.detail.attributes.updated_at; return c; };
    const matches = (a: Observation, b: Observation) => sameStatementPreview(a.statement, b.statement) && samePreflightData(normalize(a).detail, normalize(b).detail) && sameUndatedEndpoints(a.endpoints, b.endpoints) && samePreflightData(a.dated, b.dated) && samePreflightData(a.associations, b.associations);
    const timestamp = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v));
    if (!timestamp(after.detail.attributes.updated_at) || !timestamp(before.detail.attributes.updated_at)) return "uncertain";
    const expected = structuredClone(before);
    const splits = expected.detail.attributes.transactions;
    if (!Array.isArray(splits)) return "uncertain";
    const row = splits.find(r => r.transaction_journal_id === candidate.journalId);
    row.reconciled = false;
    expected.statement.activity.groups = expected.statement.activity.groups.map(g => ({ ...g, splits: g.splits.map(s => s.journalId === candidate.journalId ? { ...s, reconciled: false } : s) }));
    return matches(expected, after) ? "undone" : matches(before, after) ? "unchanged" : "uncertain";
  } catch { return "uncertain"; }
}
