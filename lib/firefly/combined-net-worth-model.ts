// Legacy filename retained for incremental updates. No converted totals are calculated.
import { addDecimal, decimalString, type DecimalString } from "../money/decimal";
import type { SummaryEntry } from "./mappers/dashboard";
import { record, text } from "./mappers/read";
import { planNativeBalanceFallback, snapshotDay } from "./balance-scope";

export type DatedBalance = { id:string; type:string; active:boolean|null; code:string|null; value:DecimalString|null; date:string|null };
export type NativeBalance = { code:string; value:DecimalString|null };
export type WorthSnapshot = { rows:SummaryEntry[]; mode:"native"|"converted"|"unknown"; nativeBalances:NativeBalance[]; nativeComplete:boolean };
const flag=(v:unknown)=>typeof v==="boolean"?v:null;
const asText=(v:unknown)=>typeof v==="string"?v:null;
function amount(v:unknown):DecimalString|null { try{return decimalString(v);}catch{return null;} }
export function mapDatedBalance(raw:unknown):DatedBalance {
  const row=record(raw), a=record(row.attributes);
  if(row.type!=="accounts")throw new Error("Unexpected account resource");
  return {id:text(row.id),type:text(a.type),active:flag(a.active),code:asText(a.currency_code),value:amount(a.current_balance),date:snapshotDay(a.current_balance_date)};
}
export function nativeBreakdown(accounts:readonly DatedBalance[], date:string) {
  const plan=planNativeBalanceFallback(accounts,date);
  if(!plan)return {nativeBalances:[],nativeComplete:false};
  const map=new Map<string,DecimalString|null>();
  for(const code of plan.unavailable)map.set(code,null);
  for(const a of plan.eligible) {
    // The scope planner verifies these fields. Keep the native sign and the
    // reported balance, including applicable virtual adjustments.
    if(a.code===null||a.value===null)throw new Error("Invalid balance scope");
    if(map.get(a.code)!==null)map.set(a.code,addDecimal(map.get(a.code)??"0",a.value));
  }
  return {nativeBalances:[...map].sort(([a],[b])=>a.localeCompare(b)).map(([code,value])=>({code,value})),nativeComplete:plan.unavailable.size===0};
}
export function nativeSummaryRows(rows:SummaryEntry[], preference:boolean|null):SummaryEntry[] {
  // A primary-currency aggregate is not a native-currency total.
  return preference===false?rows:[];
}
export function netWorthEntries(rows:readonly SummaryEntry[], primary?:string):SummaryEntry[] {
  return rows.filter(r=>r.metric==="net-worth").sort((a,b)=>a.currency.code===b.currency.code?0:a.currency.code===primary?-1:b.currency.code===primary?1:a.currency.code.localeCompare(b.currency.code));
}
export function evaluateWorth(rows:SummaryEntry[],accounts:DatedBalance[]|null,preference:boolean|null,date:string):WorthSnapshot {
  const mode=preference===false?"native":preference===true?"converted":"unknown";
  const breakdown=accounts?nativeBreakdown(accounts,date):{nativeBalances:[],nativeComplete:false};
  return {rows:nativeSummaryRows(rows,preference),mode,...breakdown};
}
