import { describe, expect, it } from "vitest";
import { filterSections, findSection, mobileSections, sections, shortcutSection } from "@/lib/shell/navigation";
import { preferenceCookie, readTheme, themeCookie } from "@/lib/shell/preferences";

describe("T0.5 navigation and preferences", () => {
  it("has all nine unique navigation routes and rejects unknown ones", () => {
    expect(sections).toHaveLength(9);
    expect(new Set(sections.map(section => section.id)).size).toBe(9);
    expect(findSection("dashboard")?.label).toBe("Dashboard");
    expect(findSection("unknown")).toBeUndefined();
  });
  it("filters pages case-insensitively", () => {
    expect(filterSections("  BUDGETS ").map(section => section.id)).toEqual(["budgets"]);
    expect(filterSections("no-such-page")).toEqual([]);
    expect(filterSections("")).toHaveLength(9);
  });
  it("resolves all specified G navigation shortcuts", () => {
    expect(["D", "t", "a", "b"].map(key => shortcutSection(key)?.id)).toEqual(["dashboard", "transactions", "accounts", "budgets"]);
    expect(shortcutSection("x")).toBeUndefined();
  });
  it("provides four mobile destinations", () => {
    expect(mobileSections.every(id => !!findSection(id))).toBe(true);
    expect(mobileSections).toHaveLength(4);
  });
  it("validates theme preferences and uses non-sensitive scoped cookies", () => {
    expect(readTheme(undefined)).toBe("system");
    expect(readTheme("invalid")).toBe("system");
    expect(readTheme("dark")).toBe("dark");
    expect(readTheme("light")).toBe("light");
    expect(preferenceCookie(themeCookie, "dark", true)).toBe("ledgerly_theme=dark; Path=/; Max-Age=31536000; SameSite=Lax; Secure");
    expect(preferenceCookie(themeCookie, "system", false)).not.toContain("Secure");
  });
});
