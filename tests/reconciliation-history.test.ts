import { describe, expect, it } from "vitest";
import { reconciliationHistory } from "../lib/firefly/reconciliation-history";
import type { StatementData } from "../lib/firefly/reconciliation-api";
import { mapAccount, mapTransaction } from "../lib/firefly/mappers";
const range = { start: "2025-06-01", end: "2025-06-30" };
const split = (id: string, extra = {}) => ({ transaction_journal_id: id, type: "transfer", date: "2025-06-15T23:00:00+08:00", description: "Recorded journal", amount: "60.0000", currency_code: "PHP", source_id: "2", destination_id: "1", reconciled: true, ...extra });
function data(splits: Record<string, unknown>[] = [split("11"), split("12", { reconciled: false })]): StatementData {
  return { account: mapAccount({ type: "accounts", id: "1", attributes: { name: "Asset", type: "asset", active: true, currency_code: "PHP" } }), range, today: "2026-12-02", opening: null, activity: { complete: true, accountId: "1", range, groups: [mapTransaction({ type: "transactions", id: "31", attributes: { transactions: splits } })] } };
}
describe("read-only journal history", () => {
  it("keeps independent split flags, transaction calendar date and exact native amount", () => {
    expect(reconciliationHistory(data())).toEqual({ status: "complete", rows: [{ groupId: "31", journalId: "11", day: "2025-06-15", description: "Recorded journal", currency: "PHP", amount: "60.0000", incoming: true, kind: "flag" }] });
  });
  it("identifies correction only from matching type and endpoint evidence", () => {
    const s = split("11", { type: "reconciliation", source_type: "Reconciliation account", destination_type: "Asset account" });
    expect(reconciliationHistory(data([s]))).toMatchObject({ status: "complete", rows: [{ kind: "correction" }] });
    expect(reconciliationHistory(data([{ ...s, source_type: "Expense account" }])).status).toBe("unavailable");
  });
  it("preserves outgoing direction and excludes out-of-range and unrelated siblings", () => {
    const s = split("11", { source_id: "1", destination_id: "2" });
    expect(reconciliationHistory(data([s, split("12", { date: "2025-07-01" }), split("13", { destination_id: "3" })]))).toMatchObject({ status: "complete", rows: [{ journalId: "11", incoming: false }] });
  });
  it("does not display a partial result on missing flag, duplicate, foreign amount or incomplete read", () => {
    for (const s of [split("12", { reconciled: null }), split("11"), split("12", { foreign_amount: "2", foreign_currency_code: "USD" })]) expect(reconciliationHistory(data([split("11"), s]))).toEqual({ status: "unavailable", rows: [] });
    const d = data(); d.activity.complete = false;
    expect(reconciliationHistory(d)).toEqual({ status: "unavailable", rows: [] });
  });
  it("distinguishes empty history from an incomplete read", () => {
    expect(reconciliationHistory(data([split("11", { reconciled: false })]))).toEqual({ status: "complete", rows: [] });
  });
});
