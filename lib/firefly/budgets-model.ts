import Decimal from "decimal.js";
import type { BudgetLimit } from "./mappers";
import { addDecimal, compareDecimal, decimalString, negateDecimal, subtractDecimal } from "../money/decimal";

export type DateRange = { start: string; end: string };
const dayMs = 86400000;
function dateIndex(value: string) {
  const day = value.slice(0, 10);
  const date = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) throw new Error("Choose valid dates.");
  return date.getTime() / dayMs;
}
export function monthRange(month: string): DateRange {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Choose a valid month.");
  const start = `${month}-01`;
  const date = new Date(`${start}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return { start, end: date.toISOString().slice(0, 10) };
}
export function overlaps(limit: DateRange, range: DateRange) { return limit.start.slice(0, 10) <= range.end && limit.end.slice(0, 10) >= range.start; }
export function paceDays(range: DateRange, today: string) {
  const start = dateIndex(range.start), end = dateIndex(range.end), now = dateIndex(today);
  const days = end - start + 1;
  if (days <= 0) throw new Error("Invalid budget period.");
  return { days, elapsed: Math.max(0, Math.min(days, now - start + 1)), phase: now < start ? "future" : now > end ? "past" : "current" } as const;
}
export type PaceStatus = "On track" | "Over pace" | "Over budget" | "Upcoming" | "Unavailable";
function visualPercent(value: Decimal) { return Decimal.max(0, Decimal.min(100, value)).toFixed(2); }
/** Presentation only. Firefly supplies signed net spending and the limit. Never convert currencies. */
export function budgetProgress(limit: BudgetLimit, today: string) {
  const timing = paceDays(limit, today);
  const Exact = Decimal.clone({ precision: Math.max(50, limit.amount.length + (limit.spent ?? []).reduce((n, row) => n + row.amount.length, 0) + 20) });
  const pacePercent = visualPercent(new Exact(timing.elapsed).times(100).div(timing.days));
  const unavailable = { status: "Unavailable" as PaceStatus, spent: null, remaining: null, fillPercent: "0", pacePercent, timing };
  if (!limit.currency.code || limit.spent === null || compareDecimal(limit.amount, "0") < 0) return unavailable;
  // Other currencies are displayed separately, never silently combined or ignored.
  if (limit.spent.some(row => row.currency.code !== limit.currency.code && compareDecimal(row.amount, "0") !== 0)) return unavailable;
  const signed = limit.spent.filter(row => row.currency.code === limit.currency.code).reduce((sum, row) => addDecimal(sum, row.amount), decimalString("0"));
  const spent = negateDecimal(signed);
  const remaining = subtractDecimal(limit.amount, spent);
  const used = new Exact(spent), cap = new Exact(limit.amount);
  const over = used.gt(cap);
  const status: PaceStatus = over ? "Over budget" : timing.phase === "future" ? "Upcoming" : used.times(timing.days).gt(cap.times(timing.elapsed)) ? "Over pace" : "On track";
  const fillPercent = cap.isZero() ? (over ? "100" : "0") : visualPercent(used.times(100).div(cap));
  return { status, spent, remaining, fillPercent, pacePercent, timing };
}
export function budgetBody(name: string, active: boolean) {
  const value = name.trim();
  if (!value || value.length > 100) throw new Error("Enter a budget name (1–100 characters).");
  return { name: value, active, fire_webhooks: true };
}
export type LimitForm = DateRange & { amount: string; currencyCode: string; notes: string };
export function limitBody(form: LimitForm) {
  if (dateIndex(form.start) >= dateIndex(form.end) || form.start.length !== 10 || form.end.length !== 10) throw new Error("The end date must be after the start date.");
  if (form.start <= "1970-01-02" || form.end >= "2038-01-17") throw new Error("Choose a period within Firefly III’s supported date range.");
  const value = decimalString(form.amount.trim());
  if (compareDecimal(value, "0") <= 0) throw new Error("Enter an amount greater than zero.");
  if (!form.currencyCode.trim()) throw new Error("Choose an enabled currency.");
  if (form.notes.length > 32768) throw new Error("Notes are too long.");
  return { amount: value, start: form.start, end: form.end, currency_code: form.currencyCode, notes: form.notes.trim() || null, fire_webhooks: true };
}
