import { calendarDay, exactReportRange, validDay } from "./calendar-date";
import type { StatementData } from "./reconciliation-api";

export type HistoryRow = Readonly<{ groupId: string; journalId: string; day: string; description: string; currency: string; amount: string; incoming: boolean; kind: "flag" | "correction" }>;
export type ReconciliationHistory = { status: "complete"; rows: readonly HistoryRow[] } | { status: "unavailable"; rows: readonly [] };
const unavailable = (): ReconciliationHistory => ({ status: "unavailable", rows: [] });
const id = (v: unknown): v is string => typeof v === "string" && /^[1-9]\d*$/.test(v);

/** Current journal flags, not an audit trail of historical sessions. The caller
 * must supply a fresh, complete bounded read from loadReconciliationStatement. */
export function reconciliationHistory(data: StatementData): ReconciliationHistory {
  try {
    const { account, range, activity, today } = data;
    exactReportRange(range, today);
    if (!id(account.id) || account.type !== "asset" || account.active !== true || !activity.complete || activity.accountId !== account.id || activity.range.start !== range.start || activity.range.end !== range.end) return unavailable();
    const groups = new Set<string>(), journals = new Set<string>();
    const rows: HistoryRow[] = [];
    for (const group of activity.groups) {
      if (!id(group.id) || groups.has(group.id) || !group.splits.length) return unavailable();
      groups.add(group.id);
      for (const s of group.splits) {
        const day = calendarDay(s.date);
        if (!id(s.journalId) || journals.has(s.journalId) || !id(s.source.id) || !id(s.destination.id) || !validDay(day)) return unavailable();
        journals.add(s.journalId);
        const incoming = s.destination.id === account.id, outgoing = s.source.id === account.id;
        if ((!incoming && !outgoing) || day < range.start || day > range.end) continue;
        if (incoming && outgoing || typeof s.reconciled !== "boolean") return unavailable();
        if (!s.reconciled && s.type !== "reconciliation") continue;
        // Use the journal's own currency and exact amount, never pc_amount.
        // Foreign amounts are excluded until account-side semantics are verified.
        if (!s.currency.code || s.currency.code !== account.currency.code || !/^[A-Z]{3}$/.test(s.currency.code) || s.foreignAmount !== null || s.foreignCurrency.code !== null || !/^\d+(?:\.\d+)?$/.test(s.amount) || !/[1-9]/.test(s.amount)) return unavailable();
        const correction = s.type === "reconciliation";
        if (correction && (!s.reconciled || (incoming ? s.sourceType !== "Reconciliation account" || s.destinationType !== "Asset account" : s.sourceType !== "Asset account" || s.destinationType !== "Reconciliation account"))) return unavailable();
        rows.push({ groupId: group.id, journalId: s.journalId, day, description: s.description, currency: s.currency.code, amount: s.amount, incoming, kind: correction ? "correction" : "flag" });
      }
    }
    rows.sort((a, b) => b.day.localeCompare(a.day) || a.groupId.localeCompare(b.groupId) || a.journalId.localeCompare(b.journalId));
    return { status: "complete", rows };
  } catch { return unavailable(); }
}
