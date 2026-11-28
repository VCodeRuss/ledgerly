import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/money/format";
describe("T0.4 money presentation", () => {
  it("preserves precision beyond the safe integer limit", () => { expect(formatMoney("9007199254740993.12", "USD", 2)).toBe("$9,007,199,254,740,993.12"); });
  it("respects currency precision", () => { expect(formatMoney("1240.0000", "JPY", 0)).toBe("¥1,240"); expect(formatMoney("1.234", "KWD", 3)).toContain("1.234"); });
  it("formats negative values and rejects non-decimal input", () => { expect(formatMoney("-65.250000", "USD", 2)).toBe("-$65.25"); expect(() => formatMoney("NaN", "USD", 2)).toThrow(); });
});
