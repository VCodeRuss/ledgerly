import Decimal from "decimal.js";
import { compareDecimal, absoluteDecimal, negateDecimal, decimalString } from "../money/decimal";
import { budgetProgress, type DateRange } from "./budgets-model";
import type { Budget, BudgetLimit } from "./mappers";
import type { CategoryInsight } from "./mappers/dashboard";
import { dashboardRange } from "./dashboard-model";

export const reportNames = { categories: "Spending by category", cashflow: "Income vs. expense", networth: "Net worth over time", budgets: "Budget performance" } as const;
export type ReportKind = keyof typeof reportNames;
export const reportKinds = Object.keys(reportNames) as ReportKind[];
export const reportPresets = ["This month", "Last 30 days", "This year", "Custom"] as const;
export type ReportPreset = typeof reportPresets[number];
export type ReportRow = { key: string; label: string; detail: string; values: (string | null)[]; status?: string };
export type ReportData = { series: string[]; rows: ReportRow[] };
export function reportRange(preset: Exclude<ReportPreset,"Custom">, now: Date) { return dashboardRange(preset, now); }
export function validateRange(range: DateRange, today: string) {
  const valid = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10) === day;
  if (!valid(range.start) || !valid(range.end)) throw new Error("Choose valid start and end dates.");
  if (range.start > range.end) throw new Error("Start date must not be after end date.");
  if (range.start < "1970-01-04" || range.end > today || range.end > "2038-01-16") throw new Error("Choose dates between January 4, 1970 and today, within Firefly III’s supported range.");
  return range;
}
export function categoryReport(rows: CategoryInsight[], code: string): ReportData {
  return { series:["Spending"], rows:rows.filter(r=>r.code===code).map(r=>({key:r.id,label:r.name,detail:"",values:[negateDecimal(r.value)]})).sort((a,b)=>compareDecimal(absoluteDecimal(b.values[0]),absoluteDecimal(a.values[0]))) };
}
export type Total = { code:string; value:string };
export function cashflowReport(incoming: Total[], outgoing: Total[], code: string): ReportData {
  const get = (rows: Total[]) => rows.find(r=>r.code===code)?.value??null;
  // Insight controllers omit currencies without matching journals, rather than emitting zero rows.
  const a=get(incoming), b=get(outgoing);
  return {series:["Income","Expense"],rows:a===null&&b===null?[]:[{key:"period",label:"Selected period",detail:"",values:[a??"0",b===null?"0":negateDecimal(b)]}]};
}
export function netWorthReport(rows: {date:string; value:string|null}[]): ReportData {
  return {series:["Net worth"],rows:rows.map(r=>({key:r.date,label:r.date,detail:"",values:[r.value]}))};
}
export function budgetReport(groups: {budget:Budget;limits:BudgetLimit[]}[],code:string,today:string): ReportData {
  return {series:["Limit","Spent","Remaining"], rows:groups.flatMap(({budget,limits})=>limits.filter(l=>l.currency.code===code).map(l=>{
    const p=budgetProgress(l,today);
    return {key:`${budget.id}:${l.id}`,label:budget.name,detail:`${l.start.slice(0,10)} – ${l.end.slice(0,10)}`,values:[l.amount,p.spent,p.remaining],status:p.status};
  }))};
}
/** Numeric values are dimensionless chart coordinates only; never used for money, CSV or labels. */
export function reportCoordinates(rows: ReportRow[], columns: number, line=false) {
  const strings=rows.flatMap(r=>r.values.slice(0,columns).filter((v):v is string=>v!==null));
  const D=Decimal.clone({precision:Math.max(50,...strings.map(v=>v.length))+24});
  const exact=strings.map(v=>new D(decimalString(v)));
  const low=line&&exact.length?D.min(...exact):new D(0);
  const high=line&&exact.length?D.max(...exact):D.max(0,...exact.map(v=>v.abs()));
  const span=high.minus(low);
  return rows.map(r=>({key:r.key, ...Object.fromEntries(r.values.slice(0,columns).map((v,i)=>[`v${i}`,v===null?null:span.isZero()?(line?50:0):Number(new D(v).minus(low).div(span).times(100).toFixed(6))]))}) as {key:string} & Record<`v${number}`,number|null>);
}
// Text fields may be user-controlled. Prefix spreadsheet formulas, but preserve exact signed amounts.
function textCell(value: string) { return quote(/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(value)?`'${value}`:value); }
function quote(value: string) { return `"${value.replaceAll('"','""')}"`; }
export function reportCsv(data: ReportData, range: DateRange, code: string): string {
  const header=["Range start","Range end","Currency","Name / date","Limit period",...data.series,"Status"].map(textCell).join(",");
  return [header,...data.rows.map(row=>[...([range.start,range.end,code,row.label,row.detail].map(textCell)),...row.values.map(v=>v===null?'""':quote(decimalString(v))),textCell(row.status??"")].join(","))].join("\r\n")+"\r\n";
}
