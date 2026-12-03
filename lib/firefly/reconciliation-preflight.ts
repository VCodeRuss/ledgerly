import { exactReportRange, type CalendarRange } from "./calendar-date";
import type { StatementData } from "./reconciliation-api";
import type { StatementResult } from "./reconciliation-model";
import type { Transaction } from "./mappers";

// M3.2b read-only confirmation scope. The caller must calculate the result
// using reconciliationStatement on the actual statement and the same request.
export type FlagRequest = Readonly<{
  accountId: string;
  range: CalendarRange;
  today: string;
  statementEndingBalance: string;
  selectedJournalIds: readonly string[];
}>;
export type PreflightReason = "invalid-request" | "unsupported-statement" | "difference" | "stale-statement" | "existing-correction" | "unsupported-endpoint" | "stale-detail" | "read-incomplete" | "unsupported-group" | "unverified-associations";
export type BlockedPreflight = { status: "blocked"; reason: PreflightReason };
export const blockedPreflight = (reason: PreflightReason): BlockedPreflight => ({ status: "blocked", reason });
const id = (value: unknown): value is string => typeof value === "string" && /^[1-9]\d*$/.test(value);
const zero = (value: unknown) => typeof value === "string" && /^-?0+(?:\.0+)?$/.test(value);

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => [k, canonical(v)]));
  }
  return value;
}
export function samePreflightData(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}
/** The pinned engine recomputes current_balance_date on undated GETs.
 * Tolerate only a pair of valid timestamp values at that exact top-level
 * attribute. Missing/malformed changes, balances, other metadata, order and
 * dated observations are never normalized. Do not use for dated reads. */
export function sameUndatedEndpoints(a: readonly { id: string; attributes: Record<string, unknown> }[], b: readonly { id: string; attributes: Record<string, unknown> }[]): boolean {
  if (a.length !== b.length) return false;
  const stamp = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v));
  return a.every((left, i) => {
    const right = b[i];
    if (samePreflightData(left, right)) return true;
    if (!stamp(left.attributes.current_balance_date) || !stamp(right.attributes.current_balance_date)) return false;
    const l = structuredClone(left), r = structuredClone(right);
    delete l.attributes.current_balance_date;
    delete r.attributes.current_balance_date;
    return samePreflightData(l, r);
  });
}
export function validFlagRequest(request: FlagRequest): boolean {
  if (!id(request.accountId) || !Array.isArray(request.selectedJournalIds) || request.selectedJournalIds.length !== 1 || !id(request.selectedJournalIds[0]) ||
      typeof request.statementEndingBalance !== "string" || request.statementEndingBalance.length > 100 || !/^-?\d+(?:\.\d{1,2}0*)?$/.test(request.statementEndingBalance)) return false;
  try { exactReportRange(request.range, request.today); } catch { return false; }
  // Single-day widening and today's changing period are not in the initial write scope.
  return request.range.start < request.range.end && request.range.end < request.today;
}

/** Complete account type=all activity is the existing-correction lookup.
 * The initial scope is one group in the entire closed statement, zero opening,
 * both journals in range, one selected. Anything else remains preview-only. */
export function statementEligibility(data: StatementData, request: FlagRequest, result: StatementResult): BlockedPreflight | { status: "eligible"; group: Transaction; journalId: string } {
  if (!validFlagRequest(request)) return blockedPreflight("invalid-request");
  if (data.account.id !== request.accountId || data.account.type !== "asset" || data.account.active !== true || data.account.currency.code !== "PHP" || data.account.currency.decimalPlaces !== 2 ||
      !samePreflightData(data.range, request.range) || data.today !== request.today || data.activity.complete !== true || data.activity.accountId !== request.accountId || !samePreflightData(data.activity.range, request.range)) return blockedPreflight("unsupported-statement");
  if (data.activity.groups.some(group => group.splits.some(split => split.type === "reconciliation"))) return blockedPreflight("existing-correction");
  if (result.status === "difference") return blockedPreflight("difference");
  if (result.status !== "exact" || !zero(result.difference) || result.currencyCode !== "PHP" || !zero(data.opening?.amount) || data.activity.groups.length !== 1 || result.rows.length !== 2) return blockedPreflight("unsupported-statement");
  const group = data.activity.groups[0], journalId = request.selectedJournalIds[0];
  if (!id(group.id) || group.splits.length !== 2 || result.rows.some(row => row.groupId !== group.id) || result.rows.filter(row => row.selected).length !== 1 || !result.rows.some(row => row.selected && row.journalId === journalId) ||
      group.splits.some(split => split.type !== "transfer" || split.reconciled !== false || !id(split.journalId) || !result.rows.some(row => row.journalId === split.journalId) || (split.source.id !== request.accountId && split.destination.id !== request.accountId))) return blockedPreflight("unsupported-statement");
  return { status: "eligible", group, journalId };
}

/** Ignore account balance-date volatility outside the statement, not group data.
 * Both the opening balance and the complete mapped activity are compared. The
 * reader separately validates the dated closing balance on every read. */
export function sameStatementPreview(a: StatementData, b: StatementData): boolean {
  const project = (s: StatementData) => ({ account: { id: s.account.id, name: s.account.name, type: s.account.type, active: s.account.active, role: s.account.role, currency: s.account.currency, primaryCurrency: s.account.primaryCurrency }, range: s.range, today: s.today, opening: s.opening, activity: s.activity });
  return samePreflightData(project(a), project(b));
}
