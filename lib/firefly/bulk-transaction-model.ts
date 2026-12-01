import type { Account, Transaction, TransactionSplit } from "./mappers";
import type { GroupChange } from "./transactions-model";
import { groupMutationRestriction } from "./transaction-status";
import type { components } from "./generated/schema";

export type BulkAction = GroupChange | { kind: "delete" } | { kind: "expense-counterparty"; destinationId: string };
export type BulkPlan = { action: BulkAction; groups: Transaction[]; blocked: {id:string; message:string}[]; target: Account | null };
export const maxBulkGroups = 50;
export const maxBulkSplits = 250;
export const bulkChanged = "This record changed since you opened the confirmation. Cancel, refresh and review it again.";
export const bulkNotConfirmed = "The requested bulk change could not be confirmed. Inspect the transaction before retrying.";
export const bulkExpenseRestriction = "Choose active expense counterparties and ordinary, unreconciled, same-currency expenses without foreign amounts.";
export const bulkLimit = "Select at most 50 transaction groups and 250 entries for one bulk operation.";

// Compare persisted values rather than derived balances or currency conversion fields.
function decimalKey(v: string | null) { return v === null ? null : v.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, ""); }
function splitState(s: TransactionSplit) {
  return { journalId:s.journalId, type:s.type, date:s.date, order:s.order, description:s.description,
    amount:decimalKey(s.amount), currency:s.currency.code, foreignAmount:decimalKey(s.foreignAmount), foreignCurrency:s.foreignCurrency.code,
    source:s.source.id, destination:s.destination.id, category:s.category.id, budget:s.budget.id, subscription:s.subscription.id,
    tags:[...new Set(s.tags)].sort(), notes:s.notes, references:s.references, reconciled:s.reconciled };
}
export function bulkSnapshot(group: Transaction) {
  return JSON.stringify({id:group.id,title:group.title,splits:group.splits.map(splitState).sort((a,b)=>(a.journalId??"").localeCompare(b.journalId??""))});
}
export function validateBulkSelection(ids: string[]) {
  const unique=[...new Set(ids)];
  if(!unique.length||unique.length>maxBulkGroups||unique.some(id=>!/^[1-9]\d*$/.test(id)))throw new Error(bulkLimit);
  return unique;
}
export function validateBulkGroup(group: Transaction) {
  const restriction=groupMutationRestriction(group);
  if(restriction)throw new Error(restriction);
  if(group.splits.length>50)throw new Error(bulkLimit);
  if(group.splits.length>1&&!group.title)throw new Error("The split group is missing its required title. No changes were submitted.");
}
export function validateBulkIdentities(groups:Transaction[]) {
  const ids=groups.flatMap(g=>g.splits.map(s=>s.journalId));
  if(new Set(groups.map(g=>g.id)).size!==groups.length||new Set(ids).size!==ids.length)throw new Error("Transaction split identities are missing or ambiguous. No changes were submitted.");
}
export function validateExpenseCounterparty(group:Transaction,target:Account,accounts:Account[]) {
  validateBulkGroup(group);
  if(target.type!=="expense"||target.active!==true)throw new Error(bulkExpenseRestriction);
  for(const s of group.splits){
    const source=accounts.find(a=>a.id===s.source.id), old=accounts.find(a=>a.id===s.destination.id);
    if(s.type!=="withdrawal"||s.reconciled!==false||s.foreignAmount!==null||s.foreignCurrency.code!==null||!source||!old||source.id===target.id||
      !["asset","cash"].includes(source.type)||source.active!==true||old.type!=="expense"||old.active!==true||
      !s.currency.code||source.currency.code!==s.currency.code||!old.currency.code||old.currency.code!==target.currency.code)throw new Error(bulkExpenseRestriction);
  }
}
export function counterpartyBody(group:Transaction,destinationId:string):components["schemas"]["TransactionUpdate"] {
  validateBulkGroup(group);
  return {apply_rules:false,fire_webhooks:false,...(group.title?{group_title:group.title}:{}),transactions:group.splits.map(s=>({transaction_journal_id:s.journalId!,source_id:s.source.id!,destination_id:destinationId}))};
}
export function confirmedBulkUpdate(before:Transaction,after:Transaction,action:Exclude<BulkAction,{kind:"delete"}>) {
  if(before.id!==after.id||before.title!==after.title||before.splits.length!==after.splits.length)return false;
  if(new Set(after.splits.map(s=>s.journalId)).size!==after.splits.length)return false;
  return before.splits.every(s=>{
    const next=after.splits.find(n=>n.journalId===s.journalId);
    if(!next)return false;
    const expected=splitState(s);
    if(action.kind==="category"&&(!action.journalId||action.journalId===s.journalId))expected.category=action.categoryId;
    if(action.kind==="tag")expected.tags=[...new Set([...s.tags,action.tag])].sort();
    if(action.kind==="expense-counterparty")expected.destination=action.destinationId;
    return JSON.stringify(expected)===JSON.stringify(splitState(next));
  });
}
