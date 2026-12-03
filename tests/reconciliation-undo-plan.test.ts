import { describe, expect, it } from "vitest";
import fixture from "./fixtures/reconciliation-flag-group.json";
import { mapAccount, mapTransaction } from "../lib/firefly/mappers";
import { planReconciliationFlag } from "../lib/firefly/reconciliation-flag-plan";
import { planRecordedUndo, observedUndoOutcome } from "../lib/firefly/reconciliation-undo-plan";
import type { ExecutionRecord } from "../lib/firefly/reconciliation-execution";
function state() {
  const detail = structuredClone(fixture);
  const range = { start: "2025-06-01", end: "2025-06-30" }, today = "2026-12-02";
  const request = { accountId: "22", range, today, selectedJournalIds: ["11"], statementEndingBalance: "60" };
  const statement = { account: mapAccount({ type: "accounts", id: "22", attributes: { type: "asset", name: "Destination", active: true, currency_code: "PHP" } }), range, today, opening: { accountId: "22", day: "2025-05-31", currencyCode: "PHP", amount: "0" }, activity: { complete: true, accountId: "22", range, groups: [mapTransaction({ type: "transactions", ...detail })] } };
  const endpoints = ["21", "22"].map(id => ({ id, attributes: { current_balance: id === "21" ? "-100" : "100" } }));
  const associations = { groupId: "31", goalEvents: { complete: true, ids: [] as string[] }, journalLinks: ["11", "12"].map(journalId => ({ journalId, complete: true, ids: [] })) };
  const dated = endpoints.flatMap(e => ["2025-05-31", range.end].map(date => ({ id: e.id, date, amount: e.attributes.current_balance, currency: "PHP" })));
  const review = { request, statement, detail, endpoints, associations };
  const candidate = planReconciliationFlag(detail, detail, "11", associations);
  if (candidate.status !== "candidate") throw new Error("Invalid synthetic candidate");
  const before = { statement, detail, endpoints, associations, dated };
  const record: ExecutionRecord = { review, before, candidate };
  const fresh = structuredClone(before);
  fresh.detail.attributes.transactions[0].reconciled = true;
  fresh.statement.activity.groups[0].splits[0].reconciled = true;
  return { record, fresh, before };
}
describe("offline inverse candidate", () => {
  it("preserves full title and membership, changes only selected flag", () => {
    const { record, fresh, before } = state();
    const result = planRecordedUndo(record, fresh);
    expect(result.status).toBe("candidate");
    if (result.status !== "candidate") throw new Error("Blocked");
    expect(result.candidate.body).toEqual({ ...record.candidate.body, transactions: record.candidate.body.transactions?.map(s => ({ ...s, reconciled: false })) });
    expect(observedUndoOutcome(result, before)).toBe("undone");
    expect(observedUndoOutcome(result, fresh)).toBe("unchanged");
    const changed = structuredClone(before); changed.detail.attributes.group_title = "Changed";
    expect(observedUndoOutcome(result, changed)).toBe("uncertain");
    expect(record.candidate.body.transactions?.[0].reconciled).toBe(true);
  });
  it("blocks already unset, changed sibling, changed metadata, balance or association", () => {
    const { record, fresh, before } = state();
    expect(planRecordedUndo(record, before).status).toBe("blocked");
    for (const mutate of [
      (s: typeof fresh) => { s.detail.attributes.transactions[1].reconciled = true; },
      (s: typeof fresh) => { s.detail.attributes.group_title = "Changed"; },
      (s: typeof fresh) => { s.endpoints[1].attributes.current_balance = "101"; },
      (s: typeof fresh) => { s.associations.goalEvents.ids = ["99"]; },
      (s: typeof fresh) => { s.statement.activity.complete = false; },
    ]) { const changed = structuredClone(fresh); mutate(changed); expect(planRecordedUndo(record, changed).status).toBe("blocked"); }
  });
  it("rejects altered original candidate and missing record", () => {
    const { record, fresh } = state();
    const changed = structuredClone(record); changed.candidate.body.group_title = "Changed";
    expect(planRecordedUndo(changed, fresh).status).toBe("blocked");
    expect(planRecordedUndo(null as unknown as ExecutionRecord, fresh).status).toBe("blocked");
  });
});
