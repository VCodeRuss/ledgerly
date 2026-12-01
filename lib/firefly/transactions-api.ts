import { bulkChanged, bulkExpenseRestriction, bulkLimit, bulkNotConfirmed, bulkSnapshot, confirmedBulkUpdate, counterpartyBody, maxBulkSplits, validateBulkGroup, validateBulkIdentities, validateBulkSelection, validateExpenseCounterparty, type BulkAction, type BulkPlan } from "./bulk-transaction-model";
import { requireUnlinkedTransfer } from "./goal-transfer-api";
import { requireCompletePages, requireCompleteTransactionPages } from "./pagination";
import { userErrorMessage } from "../ui/error-messages";
import { createFireflyClient } from "./client";
import { AccountApiError, loadAccount, loadAccounts, loadCurrencies } from "./accounts-api";
import { mapPage, mapSingle, mapTransaction, mapCategory, mapTag, type Transaction } from "./mappers";
import { groupMutationRestriction } from "./transaction-status";
import { searchQuery, filterError, metadataBody, type Filters } from "./transactions-model";

function checked(data: unknown, error: unknown, response: Response) {
  if (!response.ok || data === undefined) throw new AccountApiError(response.status, error);
  return data;
}
export async function loadTransactions(filters: Filters, page: number, signal?: AbortSignal) {
  const invalid=filterError(filters);
  if(invalid)throw new Error(invalid);
  const query = searchQuery(filters);
  const client = createFireflyClient();
  const r = query ? await client.GET("/v1/search/transactions", { params: { query: { query, page, limit: 50 } }, signal }) :
    await client.GET("/v1/transactions", { params: { query: { page, limit: 50, ...(filters.start ? { start: filters.start } : {}), ...(filters.end ? { end: filters.end } : {}) } }, signal });
  return mapPage(checked(r.data, r.error, r.response), mapTransaction);
}
// Complete, unfiltered transaction-group list for future link selection.
// Search and interactive lists retain their existing pagination behavior.
export async function loadCompleteTransactionGroups(signal?: AbortSignal) {
  const client = createFireflyClient();
  return requireCompleteTransactionPages(async (page, signal) => {
    const r = await client.GET("/v1/transactions", { params: { query: { page, limit: 50 } }, signal });
    return mapPage(checked(r.data, r.error, r.response), mapTransaction);
  }, { signal, fetchGroup: loadTransaction });
}
export async function loadTransaction(id: string, signal?: AbortSignal) {
  const r = await createFireflyClient().GET("/v1/transactions/{id}", { params: { path: { id } }, signal });
  return mapSingle(checked(r.data, r.error, r.response), mapTransaction);
}
export async function loadTransactionOptions(signal?: AbortSignal) {
  const accounts = await requireCompletePages(loadAccounts, { signal });
  const client = createFireflyClient();
  const categories = await requireCompletePages(async (page, signal) => {
    const r = await client.GET("/v1/categories", { params: { query: { page, limit: 50 } }, signal });
    return mapPage(checked(r.data, r.error, r.response), mapCategory);
  }, { signal });
  const tags = await requireCompletePages(async (page, signal) => {
    const r = await client.GET("/v1/tags", { params: { query: { page, limit: 50 } }, signal });
    return mapPage(checked(r.data, r.error, r.response), mapTag);
  }, { signal });
  const currencies = await loadCurrencies(signal);
  return { accounts, categories, tags, currencies };
}
export type { BulkAction, BulkPlan } from "./bulk-transaction-model";
async function freshCounterparty(group:Transaction, destinationId:string) {
  const ids=[...new Set([destinationId,...group.splits.flatMap(s=>[s.source.id,s.destination.id])])];
  if(ids.some(id=>!id))throw new Error(bulkExpenseRestriction);
  const accounts=await Promise.all(ids.map(async id=>{const account=await loadAccount(id!);if(account.id!==id)throw new Error(bulkExpenseRestriction);return account;}));
  const target=accounts.find(a=>a.id===destinationId)!;
  validateExpenseCounterparty(group,target,accounts);
  return target;
}
export async function previewBulk(ids:string[],action:BulkAction):Promise<BulkPlan> {
  const groups:Transaction[]=[];const blocked:BulkPlan["blocked"]=[];let target:BulkPlan["target"]=null;let count=0;
  for(const id of validateBulkSelection(ids)){
    let group:Transaction;
    try {group=await loadTransaction(id);if(group.id!==id)throw new Error(bulkChanged);}
    catch(e){blocked.push({id,message:userErrorMessage(e,"read")});continue;}
    groups.push(group);count+=group.splits.length;
    if(count>maxBulkSplits)throw new Error(bulkLimit);
    try {validateBulkGroup(group);await requireUnlinkedTransfer(group);
      if(action.kind==="expense-counterparty")target=await freshCounterparty(group,action.destinationId);
      else if(action.kind!=="delete")metadataBody(group,action);
    }catch(e){blocked.push({id,message:userErrorMessage(e,"read")});}
  }
  validateBulkIdentities(groups);
  return {action,groups,blocked,target};
}
export async function executeBulkPlan(plan:BulkPlan) {
  if(plan.blocked.length||!plan.groups.length)throw new Error("Review an eligible complete selection before confirming.");
  validateBulkSelection(plan.groups.map(g=>g.id));
  validateBulkIdentities(plan.groups);
  if(plan.groups.reduce((n,g)=>n+g.splits.length,0)>maxBulkSplits)throw new Error(bulkLimit);
  const succeeded:string[]=[];const failed:{id:string;message:string}[]=[];
  for(const approved of plan.groups){
    try{await changeTransaction(approved.id,plan.action,approved,plan.target);succeeded.push(approved.id);}
    catch(e){failed.push({id:approved.id,message:userErrorMessage(e,"write")});}
  }
  return {succeeded,failed};
}
export async function changeTransaction(id: string, action: BulkAction, approved?:Transaction, approvedTarget?:BulkPlan["target"]) {
  const client = createFireflyClient();
  const current: Transaction = await loadTransaction(id);
  const restriction = groupMutationRestriction(current);
  if (restriction) throw new Error(restriction);
  if(current.id!==id)throw new Error(bulkChanged);
  await requireUnlinkedTransfer(current);
  if(approved)validateBulkGroup(current);
  if(approved && bulkSnapshot(current)!==bulkSnapshot(approved))throw new Error(bulkChanged);
  if(action.kind==="expense-counterparty"){
    if(!approved||!approvedTarget)throw new Error(bulkChanged);
    const target=await freshCounterparty(current,action.destinationId);
    if(target.id!==approvedTarget.id||target.name!==approvedTarget.name||target.currency.code!==approvedTarget.currency.code)throw new Error(bulkChanged);
  }
  if (action.kind === "delete") {
    const r = await client.DELETE("/v1/transactions/{id}", { params: { path: { id } } });
    if (!r.response.ok) throw new AccountApiError(r.response.status, r.error);
    if(approved){
      try{await loadTransaction(id);}catch(e){if(e instanceof AccountApiError&&e.status===404)return;throw e;}
      throw new Error(bulkNotConfirmed);
    }
    return;
  }
  const r = await client.PUT("/v1/transactions/{id}", { params: { path: { id } }, body: action.kind==="expense-counterparty"?counterpartyBody(current,action.destinationId):metadataBody(current, action) });
  checked(r.data, r.error, r.response);
  const updated = await loadTransaction(id);
  if(approved){if(!confirmedBulkUpdate(current,updated,action))throw new Error(bulkNotConfirmed);return;}
  const confirmed = current.splits.length === updated.splits.length && current.splits.every(s => {
    const next = updated.splits.find(j => j.journalId === s.journalId);
    if (!next) return false;
    if (action.kind === "tag") return next.tags.includes(action.tag) && s.tags.every(t => next.tags.includes(t));
    if(action.kind!=="category")return false;
    return !action.journalId || action.journalId === s.journalId ? next.category.id === action.categoryId : next.category.id === s.category.id;
  });
  if (!confirmed) throw new Error("Firefly III returned success, but the requested metadata change could not be confirmed. Inspect the transaction before retrying.");
}
// Each write is independent; failures never imply that earlier writes rolled back.
export async function runBulk(ids: string[], action: BulkAction) {
  const succeeded: string[] = []; const failed: { id: string; message: string }[] = [];
  for (const id of [...new Set(ids)]) {
    try { await changeTransaction(id, action); succeeded.push(id); }
    catch (e) { failed.push({id, message: userErrorMessage(e,"write")}); }
  }
  return { succeeded, failed };
}
