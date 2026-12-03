import assert from "node:assert/strict";
import { it } from "vitest";
import fixture from "./fixtures/reconciliation-flag-group.json";
import { planExpandedApply, planExpandedRecordedUndo, planMixedDepositWireBody, type GeometryCandidate } from "../lib/firefly/reconciliation-expanded-plan";

type Raw = typeof fixture;
const associations = (g: Raw) => ({ groupId: g.id, goalEvents: { complete: true, ids: [] as string[] }, journalLinks: g.attributes.transactions.map(s => ({ journalId: s.transaction_journal_id, complete: true, ids: [] as string[] })) });
const requireCandidate = (r: ReturnType<typeof planExpandedApply>): GeometryCandidate => { assert.equal(r.status, "candidate"); if (r.status !== "candidate") throw new Error("Fixture planner rejected"); return r; };
const protectedKeys = ["amount", "currency_id", "source_id", "destination_id"] as const;
function setup(currency: "PHP" | "USD" = "PHP", selectedIndex = 0) {
  const before = structuredClone(fixture);
  for (const [i,s] of before.attributes.transactions.entries()) {
    Object.assign(s, { type: "deposit", source_type: "Revenue account", reconciled: i !== selectedIndex });
    if (currency === "USD") Object.assign(s, { currency_id: "43", currency_code: "USD", currency_name: "US Dollar", currency_symbol: "$" });
  }
  const selected = before.attributes.transactions[selectedIndex].transaction_journal_id;
  const a = associations(before), originalApply = requireCandidate(planExpandedApply(before, before, [selected], a));
  const after = structuredClone(before); after.attributes.transactions[selectedIndex].reconciled = true; after.attributes.updated_at = "2025-06-16T12:00:00+08:00";
  const undo = requireCandidate(planExpandedRecordedUndo(before, originalApply, after, a, a));
  return { before, after, originalApply, undo, a, selected, input: { direction: "apply" as const, before, fresh: before, originalApply, reviewed: originalApply, originalAssociations: a, freshAssociations: a } };
}
function assertBody(wire: ReturnType<typeof planMixedDepositWireBody>, full: GeometryCandidate) {
  assert.equal(wire.status, "candidate"); if (wire.status !== "candidate") throw new Error("Wire body rejected");
  const expected = structuredClone(full.body);
  for (const r of expected.transactions ?? []) if (r.reconciled === true) for (const k of protectedKeys) delete r[k];
  assert.deepEqual(wire.body, expected);
  assert.equal(wire.body.apply_rules, false); assert.equal(wire.body.fire_webhooks, false);
  assert.deepEqual(wire.body.transactions?.map(r => r.transaction_journal_id), full.body.transactions?.map(r => r.transaction_journal_id));
  for (const r of wire.body.transactions ?? []) for (const key of protectedKeys) assert.equal(Object.hasOwn(r,key), r.reconciled === false);
}
for (const currency of ["PHP","USD"] as const) for (const index of [0,1]) {
  it(`derives ${currency} mixed deposit Apply and Undo, selected index ${index}, without changing the full plan`, () => {
    const s = setup(currency,index), frozen = structuredClone(s);
    const apply = planMixedDepositWireBody(s.input); assertBody(apply,s.originalApply);
    const undo = planMixedDepositWireBody({ ...s.input, direction: "undo", fresh: s.after, reviewed: s.undo }); assertBody(undo,s.undo);
    if (apply.status !== "candidate" || undo.status !== "candidate") throw new Error("Fixture rejected");
    assert.deepEqual(apply.body.transactions?.map(r => r.reconciled),[true,true]);
    assert.deepEqual(undo.body.transactions?.map(r => r.reconciled), index === 0 ? [false,true] : [true,false]);
    assert.deepEqual(s, frozen);
  });
}
it("rejects stale metadata and an unauthorized sibling flag change", () => {
  const s = setup(); const changed = structuredClone(s.before); changed.attributes.transactions[0].amount = "61.00";
  assert.equal(planMixedDepositWireBody({...s.input,fresh:changed}).status,"blocked");
  const changedAfter = structuredClone(s.after); changedAfter.attributes.transactions[1].reconciled = false;
  assert.equal(planMixedDepositWireBody({...s.input,direction:"undo",fresh:changedAfter,reviewed:s.undo}).status,"blocked");
  assert.equal(planMixedDepositWireBody({...s.input,direction:"undo",reviewed:s.undo}).status,"blocked");
});
it("rejects mismatched reviewed or original Apply candidates including added fields", () => {
  const s = setup();
  for (const modify of [(r:GeometryCandidate) => { r.body.fire_webhooks = true; }, (r:GeometryCandidate) => { r.body.transactions![0].amount = "1.00"; }, (r:GeometryCandidate) => { r.body.transactions![1].reconciled = false; }, (r:GeometryCandidate) => { r.body.transactions!.reverse(); }, (r:GeometryCandidate) => { r.journalIds = ["12"]; }, (r:GeometryCandidate) => { Object.assign(r.body.transactions![0],{foreign_amount:"1"}); }]) {
    const changed = structuredClone(s.originalApply); modify(changed);
    assert.equal(planMixedDepositWireBody({...s.input,reviewed:changed}).status,"blocked");
    assert.equal(planMixedDepositWireBody({...s.input,originalApply:changed}).status,"blocked");
  }
});
it("rejects altered recorded inverse and associations", () => {
  const s = setup(), changed = structuredClone(s.undo); changed.body.transactions![1].reconciled = false;
  assert.equal(planMixedDepositWireBody({...s.input,direction:"undo",fresh:s.after,reviewed:changed}).status,"blocked");
  const a = structuredClone(s.a); a.journalLinks[1].complete = false;
  assert.equal(planMixedDepositWireBody({...s.input,freshAssociations:a}).status,"blocked");
  assert.equal(planMixedDepositWireBody({...s.input,originalAssociations:a,freshAssociations:a}).status,"blocked");
});
it("does not widen the reduced path to all-uncleared, single or other transaction shapes", () => {
  for (const variant of ["all-false","single","transfer"] as const) {
    const s = setup(), g = structuredClone(s.before);
    if (variant === "all-false") g.attributes.transactions[1].reconciled = false;
    if (variant === "single") g.attributes.transactions.splice(1);
    if (variant === "transfer") for (const row of g.attributes.transactions) Object.assign(row,{type:"transfer",source_type:"Asset account"});
    const a = associations(g), r = requireCandidate(planExpandedApply(g,g,[s.selected],a));
    assert.equal(planMixedDepositWireBody({...s.input,before:g,fresh:g,originalApply:r,reviewed:r,originalAssociations:a,freshAssociations:a}).status,"blocked");
  }
});
