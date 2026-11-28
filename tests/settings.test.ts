import {describe,it,expect} from "vitest";
import {calendarDays,dateFormats,defaultDisplayPreferences,displayCookie,formatDisplayDate,readDisplayPreferences,serializeDisplayPreferences,weekdayOrder} from "@/lib/shell/display-preferences";
import {preferenceCookie} from "@/lib/shell/preferences";
import {formatMoney} from "@/lib/money/format";
describe("T4.1 display preferences",()=>{
  it("uses defaults for missing or malformed cookies",()=>{expect(readDisplayPreferences(undefined)).toEqual(defaultDisplayPreferences);expect(readDisplayPreferences("%bad")).toEqual(defaultDisplayPreferences);expect(readDisplayPreferences("bad|bad|bad|bad")).toEqual(defaultDisplayPreferences);});
  it("round trips all supported preferences",()=>{const prefs={dateFormat:"day-first",numberLocale:"de-DE",weekStart:"monday",dashboardRange:"Last 30 days"} as const;const encoded=encodeURIComponent(serializeDisplayPreferences(prefs));expect(readDisplayPreferences(encoded)).toEqual(prefs);expect(readDisplayPreferences(decodeURIComponent(encoded))).toEqual(prefs);});
  it("validates each field independently",()=>{expect(readDisplayPreferences("iso|invalid|saturday|This year")).toEqual({dateFormat:"iso",numberLocale:"en-US",weekStart:"saturday",dashboardRange:"This year"});});
  it("stores only display settings in a scoped cookie",()=>{expect(preferenceCookie(displayCookie,serializeDisplayPreferences(defaultDisplayPreferences),true)).toContain("Path=/; Max-Age=31536000; SameSite=Lax; Secure");});
  it("formats every date style without timezone drift",()=>{expect(dateFormats.map(f=>formatDisplayDate("2026-11-28T23:00:00-10:00",f))).toEqual(["Nov 28, 2026","28/11/2026","11/28/2026","2026-11-28"]);expect(formatDisplayDate("2026-11-28","day-first",{weekday:true,short:true})).toBe("Saturday, 28/11");});
  it("rejects missing and impossible dates",()=>{expect(formatDisplayDate(null,"iso")).toBe("Not set");expect(formatDisplayDate("2026-02-30","iso")).toBe("Not set");});
  it("orders calendar columns according to preference",()=>{expect(weekdayOrder("monday")).toEqual(["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]);expect(weekdayOrder("saturday")[0]).toBe("Sat");expect(weekdayOrder("sunday")[0]).toBe("Sun");});
  it("handles calendar alignment, leap years and full weeks",()=>{expect(calendarDays("2026-11","sunday")[0]).toBe("2026-11-01");expect(calendarDays("2026-11","monday")[6]).toBe("2026-11-01");expect(calendarDays("2024-02","monday").filter(Boolean)).toHaveLength(29);expect(calendarDays("2026-02","monday").filter(Boolean)).toHaveLength(28);expect(calendarDays("2026-11","saturday").length%7).toBe(0);expect(calendarDays("2026-13","sunday")).toEqual([]);});
  it("formats decimal strings without converting currencies",()=>{expect(formatMoney("1234.56","USD",2,"en-US")).toBe("$1,234.56");expect(formatMoney("1234.56","USD",2,"de-DE")).toBe("1.234,56\u00a0$");});
});
