import { exactReportRange, type CalendarRange } from "./calendar-date";

export const statementPageSize = 50;

/** Plain decimal input, with a bounded length. Never coerce to a number. */
export function validStatementEnding(value: string): boolean {
  return value.length <= 100 && /^-?\d+(?:\.\d+)?$/.test(value);
}

export function statementInputProblem(range: CalendarRange, today: string, ending: string): string | null {
  try { exactReportRange(range, today); } catch { return "Choose valid statement dates in order, on or before today, within the supported date range."; }
  return validStatementEnding(ending) ? null : "Enter the statement ending balance as a decimal amount (use a period for decimals).";
}

/** Do not round a nonzero difference into an apparent zero. */
export function needsExactDisplay(value: string, places: number | null): boolean {
  if (places === null || !Number.isInteger(places) || places < 0 || places > 20) return true;
  return (value.split(".")[1] ?? "").replace(/0+$/, "").length > places;
}

/** Browser navigation only. The base is the deployment's publicBase(), never a PAT or a user-entered destination. */
export function nativeReconciliationHref(base: string | null, accountId: string, range: CalendarRange, today: string): string | null {
  if (!base || base.length > 1024 || !/^[1-9]\d*$/.test(accountId) || !/^https?:\/\/[^/]/i.test(base) || /[\\\s?#%]/.test(base)) return null;
  try {
    exactReportRange(range, today);
    const url = new URL(base);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash || /\/\//.test(url.pathname) || /\/api(?:\/v1)?\/?$/i.test(url.pathname)) return null;
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}/accounts/reconcile/${accountId}/index/${range.start}/${range.end}`;
  } catch { return null; }
}
