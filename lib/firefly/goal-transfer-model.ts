import type { Account, SavingsGoal, Transaction } from "./mappers";
import { addDecimal, compareDecimal } from "../money/decimal";
import { record } from "./mappers/read";

export const goalTransferReadOnly = "Goal-linked transfers are read-only here. Review the allocation in Firefly III.";
export const goalTransferUnavailable = "Goal association could not be verified. Refresh before editing or deleting this transfer.";
export function numericGoalId(id:string) {
  if (!/^[1-9]\d*$/.test(id) || Number(id)>2147483647) throw new Error("Choose a valid savings goal.");
  return Number(id);
}
export function eligibleGoal(goal:SavingsGoal,source?:Account,destination?:Account) {
  return !!source && !!destination && source.id!==destination.id && source.type==="asset" && destination.type==="asset" && source.active!==false && destination.active!==false && !!source.currency.code && source.currency.code===destination.currency.code && source.currency.decimalPlaces===2 && destination.currency.decimalPlaces===2 && goal.active===true && goal.currency.code===destination.currency.code && (goal.currency.decimalPlaces===null||goal.currency.decimalPlaces===2) && goal.accounts?.length===1 && goal.accounts[0].id===destination.id;
}
export function expectedAllocation(goal:SavingsGoal, amount:string) {
  const account=goal.accounts?.[0];
  if (!account || account.currentAmount===null || goal.currentAmount===null || goal.targetAmount===null || !/^\d+(?:\.\d{1,2})?$/.test(amount) || compareDecimal(amount,"0")<=0 || compareDecimal(goal.currentAmount,"0")<0 || compareDecimal(goal.targetAmount,"0")<=0 || compareDecimal(account.currentAmount,goal.currentAmount)!==0) throw new Error("Choose a goal with a verified allocation and enter a positive two-decimal amount.");
  const next=addDecimal(goal.currentAmount,amount);
  if (compareDecimal(next,goal.targetAmount)>0) throw new Error("The transfer exceeds the remaining goal target.");
  return next;
}
export function mapGoalEvent(raw:unknown) {
  const r=record(raw),a=record(r.attributes);
  const id=(v:unknown):string=>{if(typeof v!=="string"||!(/^[1-9]\d*$/).test(v))throw new Error(goalTransferUnavailable);return v;};
  if(typeof a.amount!=="string"||!(/^-?\d+(?:\.\d+)?$/).test(a.amount)||typeof a.currency_code!=="string"||!a.currency_code)throw new Error(goalTransferUnavailable);
  return {id:id(r.id),amount:a.amount,currency:a.currency_code,groupId:a.transaction_group_id==null?null:id(a.transaction_group_id),journalId:a.transaction_journal_id==null?null:id(a.transaction_journal_id)};
}
export type GoalEvent=ReturnType<typeof mapGoalEvent>;
export function eventMatchesGroup(event:GoalEvent,group:Transaction) {
  return event.groupId===group.id && event.journalId!==null && group.splits.some(s=>s.journalId===event.journalId);
}
export function confirmedGoalTransfer(group:Transaction,events:GoalEvent[],goalEvents:GoalEvent[],before:SavingsGoal,after:SavingsGoal,amount:string,sourceId:string,destinationId:string) {
  const s=group.splits[0],e=events[0];
  const expected=expectedAllocation(before,amount);
  return group.splits.length===1 && s.type==="transfer" && s.source.id===sourceId && s.destination.id===destinationId && s.currency.code===before.currency.code && s.foreignAmount===null && !s.foreignCurrency.code && compareDecimal(s.amount,amount)===0 && events.length===1 && eventMatchesGroup(e,group) && e.currency===before.currency.code && compareDecimal(e.amount,amount)===0 && goalEvents.filter(x=>eventMatchesGroup(x,group)).length===1 && goalEvents.some(x=>JSON.stringify(x)===JSON.stringify(e)) && after.id===before.id && after.currency.code===before.currency.code && after.accounts?.length===1 && after.accounts[0].id===destinationId && after.currentAmount!==null && after.accounts[0].currentAmount!==null && compareDecimal(after.currentAmount,expected)===0 && compareDecimal(after.accounts[0].currentAmount,expected)===0;
}
