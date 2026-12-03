// M3.5a: offline decision model only. Not an authorization or a transport.
// The future server adapter must authenticate the original ordered plan and
// reservations, establish completeness and independently compare full snapshots.
export type BatchObservation = "expected" | "unchanged" | "uncertain";
export type BatchReservation = Readonly<{ groupId: string; observation: BatchObservation }>;
export type BatchRow = { groupId: string; status: "verified" | "reserved-unchanged" | "uncertain" | "not-attempted" };
export type BatchProgress =
  | { status: "invalid-evidence"; rows: []; remaining: [] }
  | { status: "complete" | "fresh-review-required" | "blocked"; rows: BatchRow[]; remaining: string[] };
export const MAX_RECONCILIATION_GROUPS = 50;
const id = (value: unknown): value is string => typeof value === "string" && /^[1-9]\d{0,15}$/.test(value);
const invalid = (): BatchProgress => ({ status: "invalid-evidence", rows: [], remaining: [] });

/** Reservations must be the exact ordered prefix of the original plan. The
 * adapter must not omit unreadable reservations: pass uncertain or reject the
 * entire evidence set. A reserved group is never returned as retryable, even
 * when it appears unchanged. `remaining` is a review candidate list only;
 * it is not permission to send anything. Works for apply and recorded undo. */
export function reconciliationBatchProgress(plan: unknown, reservations: unknown): BatchProgress {
  if (!Array.isArray(plan) || plan.length === 0 || plan.length > MAX_RECONCILIATION_GROUPS ||
      !Array.from(plan).every(id) || new Set(plan).size !== plan.length ||
      !Array.isArray(reservations) || reservations.length > plan.length) return invalid();
  const rows: BatchRow[] = [];
  let blocked = false;
  for (let i = 0; i < plan.length; i++) {
    const groupId: string = plan[i];
    if (i >= reservations.length) {
      rows.push({ groupId, status: "not-attempted" });
      continue;
    }
    const r: unknown = reservations[i];
    if (!r || typeof r !== "object" || Array.isArray(r) ||
        Object.keys(r).length !== 2 || !Object.hasOwn(r, "groupId") || !Object.hasOwn(r, "observation")) return invalid();
    const { groupId: recordedId, observation } = r as Record<string, unknown>;
    if (recordedId !== groupId || (observation !== "expected" && observation !== "unchanged" && observation !== "uncertain")) return invalid();
    const status = observation === "expected" ? "verified" : observation === "unchanged" ? "reserved-unchanged" : "uncertain";
    rows.push({ groupId, status });
    if (status !== "verified") blocked = true;
  }
  // Later reservations may already exist due to a formerly verified earlier
  // step whose evidence has since drifted. Report them, but never resume.
  if (blocked) return { status: "blocked", rows, remaining: [] };
  const remaining = plan.slice(reservations.length) as string[];
  return { status: remaining.length ? "fresh-review-required" : "complete", rows, remaining };
}
