import assert from "node:assert/strict";
import { it } from "vitest";
import fixture from "./fixtures/reconciliation-flag-group.json";
import { planExpandedApply, planExpandedRecordedUndo, planExpandedStatement, type ExpandedSnapshot, type ExpandedRequest } from "../lib/firefly/reconciliation-expanded-plan";

type Raw = typeof fixture;
const group = (type: "transfer" | "deposit" | "withdrawal" = "transfer", currency: "PHP" | "USD" = "PHP", single = false) => {
  const g = structuredClone(fixture);
  if (single) g.attributes.transactions.splice(1);
  for (const s of g.attributes.transactions) {
    s.type = type;
    if (type === "deposit") s.source_type = "Revenue account";
    if (type === "withdrawal") s.destination_type = "Expense account";
    if (currency === "USD") Object.assign(s, { currency_id: "43", currency_code: "USD", currency_name: "US Dollar", currency_symbol: "$" });
  }
  if (single) Object.assign(g.attributes, { group_title: null });
  return g;
};
const associations = (g: Raw) => ({ groupId: g.id, goalEvents: { complete: true, ids: [] as string[] }, journalLinks: g.attributes.transactions.map(s => ({ journalId: s.transaction_journal_id, complete: true, ids: [] as string[] })) });
const plan = (g: Raw, ids = ["11"]) => planExpandedApply(g, structuredClone(g), ids, associations(g));
const flags = (g: Raw) => g.attributes.transactions.map(s => s.reconciled);
const applied = (g: Raw, ids: string[]) => { const a = structuredClone(g); for (const s of a.attributes.transactions) if (ids.includes(s.transaction_journal_id)) s.reconciled = true; a.attributes.updated_at = "2025-06-16T12:00:00+08:00"; return a; };
function statement(groups: Raw[], accountId = "22", opening = "25.00", closing = "125.00", ending = "85.00", selectedJournalIds = ["11"]) {
  const range = { start: "2025-06-01", end: "2025-06-30" }, today = "2025-07-01", currencyCode = groups[0].attributes.transactions[0].currency_code;
  const endpoints = new Map<string, ExpandedSnapshot["endpoints"][number]>();
  for (const g of groups) for (const s of g.attributes.transactions) for (const side of ["source", "destination"] as const) {
    const id = s[`${side}_id`], type = s[`${side}_type`];
    endpoints.set(id, { id, attributes: { name: s[`${side}_name`], type: type === "Asset account" ? "asset" : type === "Revenue account" ? "revenue" : "expense", active: true, object_has_currency_setting: true, currency_id: s.currency_id, currency_code: currencyCode, currency_decimal_places: 2 } });
  }
  const snapshot: ExpandedSnapshot = { complete: true, accountId, userId: "1", userGroupId: "1", range, today, opening: { accountId, day: "2025-05-31", currencyCode, amount: opening }, closing: { accountId, day: range.end, currencyCode, amount: closing }, groups, endpoints: [...endpoints.values()], associations: groups.map(associations) };
  const request: ExpandedRequest = { accountId, range, today, statementEndingBalance: ending, selectedJournalIds };
  return { snapshot, request };
}
const review = (s: ReturnType<typeof statement>) => planExpandedStatement(s.snapshot, structuredClone(s.snapshot), s.request);
for (const type of ["transfer", "deposit", "withdrawal"] as const) for (const currency of ["PHP", "USD"] as const) for (const single of [true, false]) {
  it(`constructs an offline ${currency} ${type} ${single ? "single" : "split"} candidate and exact inverse`, () => {
    const g = group(type, currency, single), before = structuredClone(g), result = plan(g);
    assert.equal(result.status, "candidate"); if (result.status !== "candidate") return;
    assert.equal(result.body.group_title, g.attributes.group_title); assert.equal(result.body.apply_rules, false); assert.equal(result.body.fire_webhooks, false);
    assert.deepEqual(result.body.transactions?.map(r => r.reconciled), single ? [true] : [true, false]);
    assert.deepEqual(result.body.transactions?.map(r => r.transaction_journal_id), g.attributes.transactions.map(r => r.transaction_journal_id));
    const undone = planExpandedRecordedUndo(g, result, applied(g, ["11"]), associations(g), associations(g));
    assert.equal(undone.status, "candidate"); if (undone.status === "candidate") assert.deepEqual(undone.body.transactions?.map(r => r.reconciled), flags(g));
    assert.deepEqual(g, before);
  });
}
it("preserves previously cleared siblings in apply and undo", () => {
  const g = group(); g.attributes.transactions[1].reconciled = true;
  const result = plan(g); assert.equal(result.status, "candidate"); if (result.status !== "candidate") return;
  assert.deepEqual(result.body.transactions?.map(r => r.reconciled), [true, true]);
  const undo = planExpandedRecordedUndo(g, result, applied(g, ["11"]), associations(g), associations(g));
  assert.equal(undo.status, "candidate"); if (undo.status === "candidate") assert.deepEqual(undo.body.transactions?.map(r => r.reconciled), [false, true]);
  assert.equal(plan(g, ["12"]).status, "blocked");
});
it("supports multiple selected journals in stable backend order", () => {
  const r = plan(group(), ["12", "11"]); assert.equal(r.status, "candidate"); if (r.status === "candidate") { assert.deepEqual(r.journalIds, ["11", "12"]); assert.deepEqual(r.body.transactions?.map(s => s.reconciled), [true, true]); }
});
it("rejects stale raw metadata and malformed selection", () => {
  const g = group(), stale = structuredClone(g); stale.attributes.transactions[0].description = "Changed";
  assert.equal(planExpandedApply(g, stale, ["11"], associations(g)).status, "blocked");
  for (const ids of [[], ["11", "11"], ["99"], new Array<string>(1)]) assert.equal(plan(g, ids).status, "blocked");
});
it("rejects unsafe metadata, unknown fields, dirty balances and special shapes", () => {
  for (const mutation of [{ foreign_amount: "1.00" }, { has_attachments: true }, { tags: ["tag"] }, { budget_id: "1" }, { recurrence_id: "2" }, { type: "reconciliation" }, { type: "opening balance" }, { source_type: "Debt" }, { source_balance_dirty: true }, { amount: "0.001" }, { new_field: "unknown" }, { order: 4 }, { currency_code: "EUR" }]) {
    const g = group(); Object.assign(g.attributes.transactions[0], mutation); assert.equal(plan(g).status, "blocked", JSON.stringify(mutation));
  }
});
it("rejects nonempty or incomplete association evidence for any sibling", () => {
  const g = group(), a = associations(g); a.journalLinks[1].ids.push("9"); assert.equal(planExpandedApply(g, g, ["11"], a).status, "blocked");
  a.journalLinks[1].ids = []; a.journalLinks[1].complete = false; assert.equal(planExpandedApply(g, g, ["11"], a).status, "blocked");
});
it("undo rejects altered records, metadata, title normalization and already undone state", () => {
  const g = group("deposit", "USD", true), r = plan(g); assert.equal(r.status, "candidate"); if (r.status !== "candidate") return;
  const after = applied(g, ["11"]), changed = structuredClone(after); Object.assign(changed.attributes, { group_title: "" });
  assert.equal(planExpandedRecordedUndo(g, r, changed, associations(g), associations(g)).status, "blocked");
  assert.equal(planExpandedRecordedUndo(g, r, g, associations(g), associations(g)).status, "blocked");
  assert.equal(planExpandedRecordedUndo(g, { ...r, body: { ...r.body, fire_webhooks: true } }, after, associations(g), associations(g)).status, "blocked");
});
it("checks a nonzero opening, independent closing and previously reconciled movement", () => {
  const g = group(); g.attributes.transactions[1].reconciled = true;
  assert.equal(review(statement([g], "22", "25", "125", "125")).status, "candidate");
  assert.equal(review(statement([g], "22", "25", "126", "125")).status, "blocked");
  assert.equal(review(statement([g], "22", "25", "125", "85")).status, "blocked");
});
it("handles outgoing USD movement and mixed directions across groups", () => {
  const out = group("withdrawal", "USD", true); assert.equal(review(statement([out], "21", "100", "40", "40")).status, "candidate");
  const incoming = group("deposit", "USD", true); incoming.id = "32"; const s = incoming.attributes.transactions[0]; Object.assign(s, { transaction_journal_id: "13", source_id: "23", source_name: "Revenue", destination_id: "21", destination_name: out.attributes.transactions[0].source_name });
  const r = review(statement([incoming, out], "21", "100", "100", "100", ["13", "11"])); assert.equal(r.status, "candidate"); if (r.status === "candidate") assert.deepEqual(r.groups.map(g => g.groupId), ["32", "31"]);
});
it("rejects incomplete, changed, out-of-range and wrong-user snapshots", () => {
  const s = statement([group()]); const incomplete = structuredClone(s.snapshot); incomplete.complete = false;
  assert.equal(planExpandedStatement(s.snapshot, incomplete, s.request).status, "blocked");
  const changed = structuredClone(s.snapshot); changed.opening.amount = "26"; assert.equal(planExpandedStatement(s.snapshot, changed, s.request).status, "blocked");
  s.snapshot.userId = "9"; assert.equal(review(s).status, "blocked");
  const g = group(); g.attributes.transactions[1].date = "2025-07-01T12:00:00+08:00"; assert.equal(review(statement([g])).status, "blocked");
});
it("rejects archived or wrong-currency asset endpoints and duplicate journals", () => {
  const s = statement([group()]); s.snapshot.endpoints[0].attributes.active = false; assert.equal(review(s).status, "blocked");
  s.snapshot.endpoints[0].attributes.active = true; s.snapshot.endpoints[0].attributes.currency_code = "USD"; assert.equal(review(s).status, "blocked");
  const a = group(), b = group(); b.id = "32"; assert.equal(review(statement([a,b], "22", "0", "200", "60")).status, "blocked");
});
it("rejects non-exact selections, oversized groups and invalid decimal precision", () => {
  const s = statement([group()], "22", "25", "125", "85.001"); assert.equal(review(s).status, "blocked");
  s.request.statementEndingBalance = "85"; s.request.selectedJournalIds = ["99"]; assert.equal(review(s).status, "blocked");
  const g = group(); g.attributes.transactions = Array.from({ length: 11 }, (_, i) => ({ ...g.attributes.transactions[0], order: i, transaction_journal_id: String(100+i) })); assert.equal(plan(g).status, "blocked");
});
