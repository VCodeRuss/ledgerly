import Decimal from "decimal.js";
import { compareDecimal, absoluteDecimal } from "../money/decimal";
import type { CategoryInsight, SummaryEntry, SummaryMetric } from "./mappers/dashboard";
import type { Subscription } from "./mappers";
import type { DateRange } from "./budgets-model";
import { rangeForPeriod } from "./transactions-model";

export function shiftDay(day: string, offset: number) {
  const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0,10);
}
export function dashboardRange(period: string, now: Date): DateRange {
  const range = rangeForPeriod(period, now);
  const today = rangeForPeriod("Last 30 days", now).end;
  return { start: range.start, end: today < range.end ? today : range.end };
}
export function snapshotDays(range: DateRange): string[] {
  const span = Math.round((Date.parse(range.end) - Date.parse(range.start)) / 86400000);
  return [...new Set(Array.from({ length: 5 }, (_, i) => shiftDay(range.start, Math.round(span * i / 4))))];
}
export function summaryEntry(rows: SummaryEntry[], code: string, metric: SummaryMetric) {
  return rows.find(row => row.currency.code === code && row.metric === metric);
}
export function currencyChoices(rows: SummaryEntry[], categories: CategoryInsight[], primary?: string) {
  const codes = [...new Set([...rows.map(r=>r.currency.code), ...categories.map(r=>r.code)])];
  return codes.sort((a,b)=>a===b?0:a===primary?-1:b===primary?1:a.localeCompare(b));
}
export function percentOf(value: string, cap: string): string | null {
  if (compareDecimal(cap,"0") <= 0) return null;
  const D = Decimal.clone({ precision: value.length + cap.length + 24 });
  return D.max(0, D.min(100,new D(value).times(100).div(cap))).toFixed(2);
}
export function categoryBars(rows: CategoryInsight[], code: string) {
  const list = rows.filter(r=>r.code===code && compareDecimal(r.value,"0")!==0).map(r=>({...r, magnitude:absoluteDecimal(r.value)})).sort((a,b)=>compareDecimal(b.magnitude,a.magnitude));
  const largest = list[0]?.magnitude;
  return list.map(r=>({...r, percent:largest?percentOf(r.magnitude,largest):null}));
}
export function upcomingBills(rows: Subscription[], today: string, end: string) {
  return rows.filter(r=>r.active!==false && r.nextExpectedMatch && r.nextExpectedMatch.slice(0,10)>=today && r.nextExpectedMatch.slice(0,10)<=end).sort((a,b)=>(a.nextExpectedMatch??"").localeCompare(b.nextExpectedMatch??""));
}
export function chartPoints(rows: {date:string;value:string|null}[]) {
  const values = rows.flatMap(r=>r.value===null?[]:[r.value]);
  if (values.length < 2) return [];
  const D = Decimal.clone({precision: Math.max(...values.map(v=>v.length))+24});
  const low=D.min(...values), high=D.max(...values), span=high.minus(low);
  return rows.map(r=>({...r, coordinate:r.value===null?null:span.isZero()?500:Number(new D(r.value).minus(low).times(1000).div(span).toFixed(4))}));
}
