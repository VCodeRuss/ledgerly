/** Date-only values are Gregorian calendar days, not instants. */
export type CalendarRange = { start: string; end: string };
const dayMs = 86_400_000;

export function validDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith("0000")) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

/** Browser-local today/period inputs, never UTC today. */
export function localDay(date = new Date()): string {
  return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Keep the calendar day returned by Firefly, including offset-bearing values.
 * This is NOT a conversion into the browser zone or an arbitrary reporting zone.
 * Confirm upstream normalization separately on the disposable instance. */
export function calendarDay(value: string): string {
  return value.slice(0, 10);
}

export function dayIndex(day: string): number {
  if (!validDay(day)) throw new Error("Choose valid dates.");
  return Date.parse(`${day}T00:00:00Z`) / dayMs;
}

export function shiftDay(day: string, offset: number): string {
  if (!Number.isSafeInteger(offset)) throw new Error("Invalid day offset.");
  const date = new Date((dayIndex(day) + offset) * dayMs);
  if (!Number.isFinite(date.getTime())) throw new Error("Choose valid dates.");
  const shifted = date.toISOString().slice(0, 10);
  if (!validDay(shifted)) throw new Error("Choose valid dates.");
  return shifted;
}

export function validRange(range: CalendarRange): boolean {
  return validDay(range.start) && validDay(range.end) && range.start <= range.end;
}

/** Inclusive selection; empty bounds mean unbounded. Do not reinterpret timestamps. */
export function inCalendarRange(value: string, range: CalendarRange): boolean {
  const day = calendarDay(value);
  return (!range.start || day >= range.start) && (!range.end || day <= range.end);
}

/** Only account transaction-list reads need this compatibility workaround.
 * The original selection must still be applied to each returned split. */
export function accountActivityQueryPeriod(period?: CalendarRange): CalendarRange | undefined {
  if (!period) return undefined;
  if (!validRange(period)) throw new Error("Choose valid dates.");
  if (period.start !== period.end) return period;
  return period.end === "9999-12-31"
    ? { start: shiftDay(period.start, -1), end: period.end }
    : { start: period.start, end: shiftDay(period.end, 1) };
}

/** Bills require a strictly increasing range. Current callers use multi-day
 * windows. Reject unsupported single-day input rather than mislabel bill totals. */
export function billQueryRange(range: CalendarRange): CalendarRange {
  if (!validRange(range) || range.start === range.end) throw new Error("Choose a date range of at least two days for subscriptions.");
  return range;
}

/** Exact report range, even for a single day. Do not widen aggregates. */
export function exactReportRange(range: CalendarRange, today: string): CalendarRange {
  if (!validDay(range.start) || !validDay(range.end) || !validDay(today)) throw new Error("Choose valid start and end dates.");
  if (range.start > range.end) throw new Error("Start date must not be after end date.");
  if (range.start < "1970-01-04" || range.end > today || range.end > "2038-01-16") throw new Error("Choose dates between January 4, 1970 and today, within Firefly III’s supported range.");
  return range;
}

/** Existing closing-balance snapshot requests use the previous day as start.
 * Only the as-of balance may be consumed from this window, never flow totals. */
export function closingBalanceRange(day: string): CalendarRange {
  return { start: shiftDay(day, -1), end: day };
}
