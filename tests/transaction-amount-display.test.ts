import { describe, expect, it } from "vitest";
import { editableAmount, formFromGroup, updateBody } from "../lib/firefly/transaction-editor-model";
import { mapAccount, mapTransaction } from "../lib/firefly/mappers";
import { decimalString } from "../lib/money/decimal";
import fixtures from "../mocks/fixtures.json";

describe("T4.2 editable transaction amounts", () => {
  it("removes excess trailing zeros while preserving currency display precision", () => {
    expect(editableAmount("4.000000000000", 2)).toBe("4.00");
    expect(editableAmount("25.500000000000", 2)).toBe("25.50");
    expect(editableAmount("4", 2)).toBe("4.00");
    expect(editableAmount("4.000", 0)).toBe("4");
    expect(editableAmount("4", 3)).toBe("4.000");
    expect(editableAmount("4", null)).toBe("4.00");
    expect(editableAmount("", 2)).toBe("");
  });
  it("preserves all significant decimal digits", () => {
    expect(editableAmount("4.12345678901200", 2)).toBe("4.123456789012");
    expect(editableAmount("9007199254740993.12000", 2)).toBe("9007199254740993.12");
  });
  it("normalizes existing amounts without submitting a monetary change", () => {
    const accounts = fixtures.accounts.map(mapAccount);
    const group = mapTransaction(fixtures.transactions.find(t => t.attributes.transactions[0].type === "withdrawal")!);
    const split = group.splits[0];
    const original = {...group, splits: [{...split, amount: decimalString("4.000000000000"), currency: {...split.currency, decimalPlaces: 2}}]};
    const form = formFromGroup(original);
    expect(form.splits[0].amount).toBe("4.00");
    const body = updateBody(form, accounts, original);
    expect(body.transactions?.[0].amount).toBeUndefined();
  });
});
