import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/money/format";
import { formatDisplayDate } from "@/lib/shell/display-preferences";

const provider = readFileSync(new URL("../components/features/transactions/transaction-editor.tsx", import.meta.url), "utf8");
const dialog = readFileSync(new URL("../components/features/transactions/transaction-editor-dialog.tsx", import.meta.url), "utf8");
describe("Dashboard startup", () => {
  it("loads the editor only when requested and keeps form dependencies outside the shell", () => {
    expect(provider).toContain('lazy(() => import("./transaction-editor-dialog"))');
    expect(provider).toContain("{target&&<Suspense");
    expect(provider).not.toMatch(/react-hook-form|transaction-editor-model|loadTransactionOptions/);
    expect(dialog).toContain('queryKey:["transaction-options"]');
    expect(dialog).toContain("enabled:!demo");
  });
  it("keeps the loading dialog dismissible", () => {
    expect(provider).toContain("onCancel={event=>{event.preventDefault();close();}}");
    expect(provider).toContain("onClick={close}>Cancel");
  });
  it("keeps locale, precision and symbols independent when reusing formatters", () => {
    expect(formatMoney("9007199254740993.12345678","XLT",8,"en-US","L¤")).toContain("9,007,199,254,740,993.12345678");
    expect(formatMoney("1.25","XLT",8,"en-US","A")).toContain("A");
    expect(formatMoney("1.25","XLT",8,"en-US","B")).toContain("B");
    expect(formatMoney("1234.56","USD",2,"de-DE")).toBe("1.234,56\u00a0$");
    expect(formatMoney("1234.56","USD",2,"en-US")).toBe("$1,234.56");
    expect(formatMoney("1234","JPY",0,"en-US")).toBe("¥1,234");
  });
  it("keeps full, short, weekday and numeric date formats independent", () => {
    expect(formatDisplayDate("2026-11-28","medium")).toBe("Nov 28, 2026");
    expect(formatDisplayDate("2026-11-28","medium",{short:true})).toBe("Nov 28");
    expect(formatDisplayDate("2026-11-28","medium",{weekday:true})).toBe("Saturday, Nov 28, 2026");
    expect(formatDisplayDate("2026-11-28","day-first")).toBe("28/11/2026");
    expect(formatDisplayDate("2026-11-28","medium")).toBe("Nov 28, 2026");
  });
});
