import assert from "node:assert/strict";
import { it } from "vitest";
import { reconciliationBatchProgress as progress } from "../lib/firefly/reconciliation-batch-progress";

const plan = ["31", "32", "33"];
const record = (groupId: string, observation: string) => ({ groupId, observation });

it("requires a new review even if nothing has been reserved", () => {
  assert.deepEqual(progress(plan, []), { status: "fresh-review-required", rows: plan.map(groupId => ({ groupId, status: "not-attempted" })), remaining: plan });
});
it("only exposes the untouched suffix after a verified prefix", () => {
  assert.deepEqual(progress(plan, [record("31", "expected")]), { status: "fresh-review-required", rows: [{ groupId: "31", status: "verified" }, { groupId: "32", status: "not-attempted" }, { groupId: "33", status: "not-attempted" }], remaining: ["32", "33"] });
});
it("blocks uncertain reserved steps even with other groups untouched", () => {
  const result = progress(plan, [record("31", "expected"), record("32", "uncertain")]);
  assert.equal(result.status, "blocked"); assert.deepEqual(result.remaining, []);
  assert.equal(result.rows[1]?.status, "uncertain"); assert.equal(result.rows[2]?.status, "not-attempted");
});
it("never retries an unchanged reserved group", () => {
  const result = progress(plan, [record("31", "unchanged")]);
  assert.equal(result.status, "blocked"); assert.deepEqual(result.remaining, []);
  assert.equal(result.rows[0]?.status, "reserved-unchanged");
});
it("reports later reservations but blocks when an earlier observation drifts", () => {
  const result = progress(plan, [record("31", "uncertain"), record("32", "expected")]);
  assert.equal(result.status, "blocked"); assert.deepEqual(result.remaining, []);
  assert.equal(result.rows[1]?.status, "verified");
});
it("completes only when every reserved group is verified", () => {
  const result = progress(plan, plan.map(groupId => record(groupId, "expected")));
  assert.equal(result.status, "complete"); assert.deepEqual(result.remaining, []);
  assert.ok(result.rows.every(row => row.status === "verified"));
});
it("rejects skipped, duplicate, out-of-order and extra reservations", () => {
  for (const records of [[record("32", "expected")], [record("31", "expected"), record("31", "expected")], [record("31", "expected"), record("33", "expected")], [...plan.map(groupId => record(groupId, "expected")), record("34", "expected")]]) assert.equal(progress(plan, records).status, "invalid-evidence");
});
it("rejects malformed or incomplete observation records", () => {
  for (const records of [[null], [record("31", "success")], [{ groupId: "31" }], [{ ...record("31", "expected"), retry: true }], new Array(1), null]) assert.equal(progress(plan, records).status, "invalid-evidence");
});
it("rejects invalid, duplicate, sparse or oversized plans", () => {
  for (const candidate of [[], ["31", "31"], [31], ["0"], ["031"], ["12345678901234567"], new Array(1), Array.from({ length: 51 }, (_, i) => String(i + 1)), null]) assert.equal(progress(candidate, []).status, "invalid-evidence");
});
it("does not mutate the plan or reservation evidence", () => {
  const frozenPlan = Object.freeze([...plan]);
  const reservations = Object.freeze([Object.freeze(record("31", "expected"))]);
  const result = progress(frozenPlan, reservations);
  assert.ok(result.status === "fresh-review-required");
  result.remaining.push("99");
  assert.deepEqual(frozenPlan, plan); assert.deepEqual(reservations, [record("31", "expected")]);
});
