import Decimal from "decimal.js";
import { addDecimal, compareDecimal, subtractDecimal } from "../money/decimal";
import type { Currency, SavingsGoal } from "./mappers";

export type GoalForm = { name: string; target: string; accountId: string; currency: string; start: string; deadline: string; notes: string };
export type Allocation = { account_id: string; current_amount: string };
export function validDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10) === value;
}
export function positive(value: string, places: number) {
  return /^\d+(?:\.\d+)?$/.test(value) && value.length <= 64 && (value.split(".")[1]?.length ?? 0) <= places && compareDecimal(value,"0") > 0;
}
export function createGoalBody(form: GoalForm, places: number, selectedCurrency: Pick<Currency,"id"|"code">) {
  if (!form.name.trim() || form.name.trim().length > 255) throw new Error("Enter a goal name (up to 255 characters).");
  if (!form.accountId || !/^[A-Z]{3}$/.test(form.currency)) throw new Error("Choose an asset account with a known currency.");
  if (selectedCurrency.code !== form.currency || !/^[1-9]\d*$/.test(selectedCurrency.id)) throw new Error("The account currency could not be resolved to a Firefly III currency ID.");
  if (!positive(form.target,places)) throw new Error(`Enter a positive target with at most ${places} decimal places.`);
  if (!validDay(form.start) || form.start <= "1970-01-01" || form.start >= "2038-01-17") throw new Error("Choose a valid start date before January 17, 2038.");
  if (form.deadline && (!validDay(form.deadline) || form.deadline <= form.start)) throw new Error("Target date must be after the start date.");
  if (form.notes.length > 65000) throw new Error("Notes are too long.");
  // The v6.7.8 StoreRequest uses account_id and transaction_currency_code,
  // The factory also looks up the ID even when only a code was supplied.
  // Send both matching values to prevent a fallback to the primary currency.
  return { name: form.name.trim(), target_amount: form.target, start_date: form.start,
    ...(form.deadline ? {target_date: form.deadline} : {}), notes: form.notes,
    transaction_currency_code: form.currency, transaction_currency_id: selectedCurrency.id, accounts: [{account_id: form.accountId, current_amount: "0"}] };
}
export function allocations(goal: SavingsGoal): Allocation[] {
  if (!goal.accounts?.length) throw new Error("No linked accounts are available.");
  const rows = goal.accounts.map(a => {
    if (!a.id || a.currentAmount === null || compareDecimal(a.currentAmount,"0") < 0) throw new Error("A linked account has unavailable allocation information.");
    return {account_id:a.id,current_amount:a.currentAmount as string};
  });
  if (new Set(rows.map(a=>a.account_id)).size !== rows.length) throw new Error("Duplicate linked account IDs.");
  return rows;
}
export function allocationBody(goal: SavingsGoal, accountId: string, direction: "add"|"remove", value: string) {
  const places = goal.currency.decimalPlaces;
  if (!goal.currency.code || places === null || !positive(value,places)) throw new Error("Enter a positive amount within the goal currency precision.");
  const rows = allocations(goal);
  const account = rows.find(a=>a.account_id===accountId);
  if (!account) throw new Error("Choose a linked account.");
  if (direction === "remove" && compareDecimal(value,account.current_amount)>0) throw new Error("Cannot remove more than is allocated to this account.");
  if (direction === "add" && goal.targetAmount !== null && compareDecimal(goal.targetAmount,"0")>0) {
    if (goal.currentAmount === null) throw new Error("The current goal total is unavailable.");
    if (compareDecimal(addDecimal(goal.currentAmount,value),goal.targetAmount)>0) throw new Error("Cannot allocate more than the remaining target.");
  }
  return {accounts:rows.map(a=>a.account_id===accountId?{...a,current_amount:direction==="add"?addDecimal(a.current_amount,value):subtractDecimal(a.current_amount,value)}:a)};
}
export function progress(goal: SavingsGoal) {
  if (goal.targetAmount === null || goal.currentAmount === null || compareDecimal(goal.targetAmount,"0")<=0) return null;
  const D = Decimal.clone({precision:goal.targetAmount.length + goal.currentAmount.length + 24});
  return D.max(0,D.min(100,new D(goal.currentAmount).times(100).div(goal.targetAmount))).toFixed(1);
}
// Presentation-only linear estimate using the current allocation and elapsed calendar days.
// No event history is reconstructed; one-off initial contributions can distort this estimate.
export function projectedDate(goal: SavingsGoal,today: string): string|null {
  const start=goal.startDate?.slice(0,10);
  if (!start || !validDay(start) || !validDay(today) || goal.currentAmount===null || goal.targetAmount===null || compareDecimal(goal.currentAmount,"0")<=0 || compareDecimal(goal.targetAmount,goal.currentAmount)<=0) return null;
  const elapsed = (Date.parse(today)-Date.parse(start))/86400000;
  if (elapsed<1) return null;
  const D=Decimal.clone({precision:goal.currentAmount.length + goal.targetAmount.length + 24});
  const days = new D(subtractDecimal(goal.targetAmount,goal.currentAmount)).times(elapsed).div(goal.currentAmount).ceil();
  if (days.gt(36525)) return null;
  const date = new Date(Date.parse(today));
  date.setUTCDate(date.getUTCDate()+Number(days.toFixed(0)));
  return date.toISOString().slice(0,10);
}

export type GoalMetadataForm = {name:string;target:string;deadline:string};
export function editGoalBody(goal:SavingsGoal, form:GoalMetadataForm) {
  const name=form.name.trim();
  if (!name || name.length>255) throw new Error("Enter a goal name (up to 255 characters).");
  const places=goal.currency.decimalPlaces;
  if (!goal.currency.code || places===null || !positive(form.target,places)) throw new Error("Enter a positive target within the goal currency precision.");
  if (goal.currentAmount===null) throw new Error("The current allocation is unavailable.");
  // Firefly III reduces existing allocations if the new target is below the saved amount.
  if (compareDecimal(form.target,goal.currentAmount)<0) throw new Error("Target cannot be below the saved amount. Remove money first.");
  const start=goal.startDate?.slice(0,10);
  const originalDeadline=goal.targetDate?.slice(0,10)??"";
  if (form.deadline && (!validDay(form.deadline) || !start || !validDay(start) || form.deadline<=start)) throw new Error("Target date must be after the goal's start date.");
  // The v6.7.8 server leaves account links unchanged when accounts is absent.
  // Include the existing start date when changing a deadline to satisfy after:start_date.
  // Never send currency, notes, grouping or allocation fields in a metadata-only edit.
  return {name,target_amount:form.target,...(form.deadline!==originalDeadline ? {target_date:form.deadline||null,...(form.deadline&&start?{start_date:start}:{})}: {})};
}
export function sameGoalState(a:SavingsGoal,b:SavingsGoal) {
  const equal=(x:string|null,y:string|null)=>x===null||y===null?x===y:compareDecimal(x,y)===0;
  return a.id===b.id && a.name===b.name && a.currency.code===b.currency.code && a.startDate===b.startDate && a.targetDate===b.targetDate && equal(a.targetAmount,b.targetAmount) && equal(a.currentAmount,b.currentAmount) && sameGoalAllocations(a,b);
}
export function sameGoalAllocations(a:SavingsGoal,b:SavingsGoal) {
  if(a.accounts===null||b.accounts===null) return a.accounts===b.accounts;
  const equal=(x:string|null,y:string|null)=>x===null||y===null?x===y:compareDecimal(x,y)===0;
  return a.accounts.length===b.accounts.length && a.accounts.every(x=>b.accounts?.some(y=>x.id===y.id&&equal(x.currentAmount,y.currentAmount)));
}
