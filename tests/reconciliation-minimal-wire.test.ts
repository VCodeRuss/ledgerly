import assert from "node:assert/strict";
import { it } from "vitest";
import fixture from "./fixtures/reconciliation-flag-group.json";
import { planExpandedApply, planExpandedRecordedUndo, planMinimalReconciliationWireBody } from "../lib/firefly/reconciliation-expanded-plan";

function sample(single: boolean, mixed: boolean, selected = ["11"]) {
  const before = structuredClone(fixture);
  if (single) before.attributes.transactions.splice(1);
  else before.attributes.transactions[1].reconciled = mixed;
  const associations = { groupId: before.id, goalEvents: { complete: true, ids: [] as string[] }, journalLinks: before.attributes.transactions.map(row => ({ journalId: row.transaction_journal_id, complete: true, ids: [] as string[] })) };
  const originalApply = planExpandedApply(before, before, selected, associations);
  if (originalApply.status !== "candidate") throw new Error("Fixture not eligible");
  const applied = structuredClone(before);
  for (const row of applied.attributes.transactions) if (selected.includes(row.transaction_journal_id)) row.reconciled = true;
  const undo = planExpandedRecordedUndo(before, originalApply, applied, associations, associations);
  if (undo.status !== "candidate") throw new Error("Undo not eligible");
  return { before, applied, originalApply, undo, originalAssociations: associations, freshAssociations: associations };
}
for (const [single, mixed] of [[true,false],[false,false],[false,true]] as const) {
  it(`derives exact minimal ${single ? "single" : mixed ? "mixed" : "split"} Apply and recorded inverse without changing the full plan`, () => {
    const s = sample(single, mixed), saved = structuredClone(s);
    for (const direction of ["apply", "undo"] as const) {
      const r = planMinimalReconciliationWireBody({ ...s, direction, fresh: direction === "apply" ? s.before : s.applied, reviewed: direction === "apply" ? s.originalApply : s.undo });
      assert.deepEqual(r, { status: "candidate", body: { ...(single ? {} : { group_title: s.before.attributes.group_title }), apply_rules: false, fire_webhooks: false, transactions: [{ transaction_journal_id: "11", reconciled: direction === "apply" }, ...(single ? [] : [{ transaction_journal_id: "12" }])] } });
    }
    assert.deepEqual(s, saved);
  });
}
it("rejects altered original or reviewed candidate, stale group and associations", () => {
  const s = sample(false, true), input = { ...s, direction: "apply" as const, fresh: s.before, reviewed: s.originalApply };
  const stale = structuredClone(s.before); stale.attributes.transactions[1].description = "Changed";
  assert.equal(planMinimalReconciliationWireBody({ ...input, fresh: stale }).status, "blocked");
  assert.equal(planMinimalReconciliationWireBody({ ...input, reviewed: { ...s.originalApply, body: { ...s.originalApply.body, apply_rules: true } } }).status, "blocked");
  assert.equal(planMinimalReconciliationWireBody({ ...input, originalApply: { ...s.originalApply, journalIds: ["12"] } }).status, "blocked");
  assert.equal(planMinimalReconciliationWireBody({ ...input, freshAssociations: { ...s.freshAssociations, goalEvents: { complete: false, ids: [] } } }).status, "blocked");
});
it("rejects premature or changed Undo", () => {
  const s = sample(false, true), input = { ...s, direction: "undo" as const, fresh: s.applied, reviewed: s.undo };
  assert.equal(planMinimalReconciliationWireBody({ ...input, fresh: s.before }).status, "blocked");
  const changed = structuredClone(s.applied); changed.attributes.transactions[1].reconciled = false;
  assert.equal(planMinimalReconciliationWireBody({ ...input, fresh: changed }).status, "blocked");
});
it("retains all selected IDs in original order", () => {
  const s = sample(false, false, ["12", "11"]);
  const r = planMinimalReconciliationWireBody({ ...s, direction: "apply", fresh: s.before, reviewed: s.originalApply });
  assert.equal(r.status, "candidate"); if (r.status === "candidate") assert.deepEqual(r.body.transactions, [{ transaction_journal_id: "11", reconciled: true }, { transaction_journal_id: "12", reconciled: true }]);
});
