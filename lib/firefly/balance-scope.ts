import { calendarDay, validDay } from "./calendar-date";

/** Candidate account scope, NOT Firefly's native net-worth inclusion policy. */
export function balanceScope(type: string): "asset" | "liability" | "counterparty" | "system" | "unknown" {
  const t = type.toLowerCase().replace(/ account$/, "").replaceAll(" ", "-");
  if (["asset", "default"].includes(t)) return "asset";
  if (["loan", "debt", "mortgage", "liability", "liabilities"].includes(t)) return "liability";
  if (["expense", "revenue", "beneficiary"].includes(t)) return "counterparty";
  if (["initial-balance", "import", "reconciliation", "cash"].includes(t)) return "system";
  return "unknown";
}

/** Firefly reports a calendar date, not the browser's local date. Date-only
 * values are supported by the existing fixture. Reject malformed timestamps. */
export function snapshotDay(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const day = calendarDay(value);
  if (!validDay(day)) return null;
  if (value === day) return day;
  return /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    && Number.isFinite(Date.parse(value)) ? day : null;
}

type BalanceInput = { id: string; type: string; active: boolean | null; code: string | null; value: string | null; date: string | null };

/** Active, dated account balances are a separate metric. We cannot infer
 * historical account status, native net-worth scope, or a statement total.
 * Missing currency or unknown account type can affect any subtotal: withhold
 * the entire breakdown. Missing known-currency data invalidates that currency. */
export function planNativeBalanceFallback<T extends BalanceInput>(accounts: readonly T[], date: string) {
  if (!validDay(date) || accounts.some(a => !a.id.trim()) || new Set(accounts.map(a => a.id)).size !== accounts.length) return null;
  const eligible: T[] = [];
  const unavailable = new Set<string>();
  for (const a of accounts) {
    if (a.active === false) continue;
    const scope = balanceScope(a.type);
    if (scope === "counterparty" || scope === "system") continue;
    if (scope === "unknown" || !a.code || a.code.trim() !== a.code) return null;
    if (a.active !== true || a.value === null || a.date !== date) unavailable.add(a.code);
    else eligible.push(a);
  }
  return { eligible, unavailable };
}
