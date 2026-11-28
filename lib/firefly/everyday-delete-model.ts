import type { Budget, BudgetLimit } from "./mappers";
import type { SubscriptionDetail } from "./mappers/subscriptions";
import type { Recurrence } from "./mappers/recurrences";

export type DeleteTarget = {kind:"budget"; record:Budget} | {kind:"limit"; record:BudgetLimit; budget:Budget} | {kind:"subscription"; record:SubscriptionDetail} | {kind:"recurrence"; record:Recurrence};
export function deletionDetails(target:DeleteTarget) {
  switch(target.kind) {
    case "budget": return {label:"budget",name:target.record.name,warning:"All period limits, automatic budget settings, notes, attachments and budget assignments will be removed. Transactions remain. Review any rules or schedules referring to this budget."};
    case "limit": return {label:"period limit",name:`${target.budget.name} · ${target.record.start.slice(0,10)} – ${target.record.end.slice(0,10)} · ${target.record.amount} ${target.record.currency.code??""}`,warning:"Only this period limit will be removed. The budget and its transactions remain. Firefly III may recalculate available budget totals."};
    case "subscription": return {label:"subscription",name:target.record.name,warning:"The subscription, notes and attachments will be removed. Existing payments remain, but will no longer be tracked by this subscription. Review any rules referring to it."};
    case "recurrence": return {label:"recurring schedule",name:target.record.title,warning:"The schedule and its transaction templates will be removed. Previously created transactions remain. A scheduled payment already in progress may still finish."};
  }
}
// Ignore computed spending, payment dates and future occurrence lists. Compare the saved definition.
export function deletionFingerprint(target:DeleteTarget):string {
  switch(target.kind) {
    case "budget": {const b=target.record;return JSON.stringify([target.kind,b.id,b.name,b.active,b.autoBudgetType]);}
    case "limit": {const l=target.record;return JSON.stringify([target.kind,target.budget.id,target.budget.name,l.id,l.budgetId,l.start,l.end,l.amount,l.currency.code,l.notes]);}
    case "subscription": {const b=target.record;return JSON.stringify([target.kind,b.id,b.name,b.active,b.currency.code,b.minimumAmount,b.maximumAmount,b.date,b.repeatFrequency,b.skip,b.notes,b.endDate,b.renewalDate]);}
    case "recurrence": {const r=target.record;return JSON.stringify([target.kind,r.id,r.title,r.type,r.description,r.firstDate,r.repeatUntil,r.count,r.active,r.applyRules,r.notes,r.repetitions.map(p=>[p.type,p.moment,p.skip,p.weekend]),r.transactions]);}
  }
}
export function requireUnchangedDeletion(original:DeleteTarget,current:DeleteTarget) {
  if(deletionFingerprint(original)!==deletionFingerprint(current)) throw new Error("This record changed since you opened the confirmation. Cancel, refresh and review it again.");
  if(current.kind==="limit"&&current.record.budgetId!==current.budget.id) throw new Error("This limit does not belong to the selected budget.");
}
