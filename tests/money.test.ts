import { describe, expect, it } from "vitest";
import { absoluteDecimal, addDecimal, compareDecimal, decimalString, money, negateDecimal, roundDecimal, subtractDecimal, sumMoney } from "../lib/money/decimal";
import { formatMoney } from "../lib/money/format";

describe("T1.1 decimal money utilities", () => {
  it("adds decimal fractions exactly", () => expect(addDecimal("0.1", "0.2")).toBe("0.3"));
  it("preserves precision above safe integer limits and 20 significant digits", () => {
    expect(addDecimal("9007199254740993.12", "0.01")).toBe("9007199254740993.13");
    expect(addDecimal("999999999999999999999999999999.999", "0.001")).toBe("1000000000000000000000000000000");
    expect(addDecimal("1000000000000000000000000000000", "0.00000000000000000001")).toBe("1000000000000000000000000000000.00000000000000000001");
  });
  it("subtracts, compares and handles signs", () => {
    expect(subtractDecimal("1", "1.01")).toBe("-0.01");
    expect(compareDecimal("0.10", "0.1")).toBe(0);
    expect(compareDecimal("-1", "0")).toBe(-1);
    expect(compareDecimal("1", "0")).toBe(1);
    expect(negateDecimal("12.34")).toBe("-12.34");
    expect(absoluteDecimal("-12.34")).toBe("12.34");
  });
  it("rounds explicitly and formats PHP, EUR and USD", () => {
    expect(roundDecimal("1.005", 2)).toBe("1.01");
    expect(roundDecimal("-1.005", 2)).toBe("-1.01");
    expect(formatMoney("124580.00", "PHP", 2, "en-PH")).toContain("124,580.00");
    expect(formatMoney("12.50", "EUR", 2)).toBe("€12.50");
    expect(formatMoney("12.50", "USD", 2)).toBe("$12.50");
  });
  it("rejects non-decimal input", () => {
    for (const bad of [1, null, "NaN", "Infinity", "1e3", "1,000", "", " 1.00"]) expect(() => decimalString(bad)).toThrow();
    expect(decimalString("-0.0000")).toBe("-0.0000");
  });
  it("sums same-currency values only", () => {
    expect(sumMoney("USD", [money("0.1", "USD"), money("0.2", "USD")])).toEqual({ amount: "0.3", currencyCode: "USD" });
    expect(() => sumMoney("USD", [money("1", "EUR")])).toThrow("Cannot sum different currencies");
    expect(sumMoney("PHP", [])).toEqual({ amount: "0", currencyCode: "PHP" });
  });
});
