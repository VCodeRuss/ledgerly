import { createFireflyClient } from "./client";
import { AccountApiError, loadAccounts, loadCurrencies, nextPage } from "./accounts-api";
import { mapPage, mapSingle, mapSavingsGoal, type Account, type SavingsGoal } from "./mappers";
import { allocationBody, allocations, createGoalBody, editGoalBody, sameGoalState, sameGoalAllocations, type GoalForm, type GoalMetadataForm } from "./goals-model";
import { compareDecimal } from "../money/decimal";
import type { components } from "./generated/schema";
function checked(data:unknown,error:unknown,response:Response) {
  if (!response.ok || data===undefined) throw new AccountApiError(response.status,error);
  return data;
}
export async function loadGoals(page:number,signal?:AbortSignal) {
  const r=await createFireflyClient().GET("/v1/piggy-banks",{params:{query:{page,limit:50}},signal});
  return mapPage(checked(r.data,r.error,r.response),mapSavingsGoal);
}
export async function loadGoal(id:string,signal?:AbortSignal) {
  const r=await createFireflyClient().GET("/v1/piggy-banks/{id}",{params:{path:{id}},signal});
  return mapSingle(checked(r.data,r.error,r.response),mapSavingsGoal);
}
export async function loadGoalAccounts(signal?:AbortSignal) {
  const rows:Account[]=[];
  for(let page=1;;page++) {
    const result=await loadAccounts(page,signal);
    rows.push(...result.items.filter(a=>a.type==="asset" && a.active!==false && a.currency.code && a.currency.decimalPlaces!==null));
    if(!nextPage(result)) return rows;
  }
}
export async function createGoal(form:GoalForm,places:number) {
  const currencies=await loadCurrencies();
  const selectedCurrency=currencies.find(c=>c.code===form.currency);
  if(!selectedCurrency) throw new Error("The selected account currency is not enabled in Firefly III.");
  const body=createGoalBody(form,places,selectedCurrency);
  // Narrow compatibility adapter: verified against v6.7.8's actual StoreRequest.
  // No global weakening of the generated client or proxy validation.
  const r=await createFireflyClient().POST("/v1/piggy-banks",{body:body as unknown as components["schemas"]["PiggyBankStore"]});
  const created=mapSingle(checked(r.data,r.error,r.response),mapSavingsGoal);
  if(created.currency.code!==form.currency) throw new Error(`Firefly III created goal #${created.id} in ${created.currency.code??"an unknown currency"}, not ${form.currency}. Close and refresh the goals list before retrying.`);
}
export async function adjustGoal(original:SavingsGoal,accountId:string,direction:"add"|"remove",value:string) {
  const current=await loadGoal(original.id);
  const before=allocations(original), latest=allocations(current);
  if (current.currency.code!==original.currency.code || current.targetAmount!==original.targetAmount || current.currentAmount!==original.currentAmount || before.length!==latest.length || before.some(a=>!latest.some(b=>a.account_id===b.account_id && compareDecimal(a.current_amount,b.current_amount)===0))) throw new Error("This goal changed while editing. Close and reopen the editor.");
  const body=allocationBody(current,accountId,direction,value);
  // Preserve every linked account; the server syncs the complete set.
  const r=await createFireflyClient().PUT("/v1/piggy-banks/{id}",{params:{path:{id:original.id}},body:body as unknown as components["schemas"]["PiggyBankUpdate"]});
  if(!r.response.ok) throw new AccountApiError(r.response.status,r.error);
  // A successful status can still omit an allocation the server rejected. Confirm actual state.
  const saved=await loadGoal(original.id);
  if(saved.currency.code!==current.currency.code) throw new Error("Firefly III returned a different goal currency. Refresh and inspect the goal before trying again.");
  const after=allocations(saved);
  if (after.length!==body.accounts.length || body.accounts.some(a=>!after.some(b=>b.account_id===a.account_id && compareDecimal(b.current_amount,a.current_amount)===0))) throw new Error("Firefly III did not return the requested allocation. Refresh and inspect the goal before trying again.");
}

export async function editGoal(original:SavingsGoal, form:GoalMetadataForm) {
  const current=await loadGoal(original.id);
  if (!sameGoalState(original,current)) throw new Error("This goal changed while editing. Close and reopen the editor.");
  const body=editGoalBody(current,form);
  const r=await createFireflyClient().PUT("/v1/piggy-banks/{id}",{params:{path:{id:current.id}},body});
  if (!r.response.ok) throw new AccountApiError(r.response.status,r.error);
  const saved=await loadGoal(current.id);
  if(saved.currency.code!==current.currency.code || !sameGoalAllocations(current,saved) || saved.currentAmount===null || current.currentAmount===null || compareDecimal(saved.currentAmount,current.currentAmount)!==0 || saved.name!==body.name || saved.targetAmount===null || compareDecimal(saved.targetAmount,body.target_amount)!==0 || (saved.targetDate?.slice(0,10)??"")!==form.deadline) throw new Error("Firefly III did not return the expected goal details. Refresh and inspect the goal before retrying.");
}
export async function deleteGoal(original:SavingsGoal) {
  const current=await loadGoal(original.id);
  if (!sameGoalState(original,current)) throw new Error("This goal changed since confirmation opened. Close and reopen the confirmation.");
  const r=await createFireflyClient().DELETE("/v1/piggy-banks/{id}",{params:{path:{id:current.id}}});
  if (!r.response.ok) throw new AccountApiError(r.response.status,r.error);
}
