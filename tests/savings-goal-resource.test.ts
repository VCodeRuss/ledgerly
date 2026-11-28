import { describe, expect, it } from "vitest";
import fixtures from "../mocks/fixtures.json";
import { mapSavingsGoal } from "../lib/firefly/mappers";

const sample = fixtures["piggy-banks"][0];
describe("T2.3 savings goal resource compatibility", () => {
  it("accepts the Firefly III v6.7.8 hyphenated resource", () => {
    expect(mapSavingsGoal({ ...sample, type: "piggy-banks" })).toEqual(mapSavingsGoal(sample));
  });
  it("rejects unrelated resource types", () => {
    expect(() => mapSavingsGoal({ ...sample, type: "accounts" })).toThrow(TypeError);
  });
});
