import { createFireflyClient } from "./client";
import { AccountApiError } from "./accounts-api";
import { mapPage } from "./mappers/read";
import type { Transaction } from "./mappers";
import { requireCompletePages } from "./pagination";
import { loadGoals } from "./goals-api";
import { eventMatchesGroup, goalTransferReadOnly, goalTransferUnavailable, mapGoalEvent } from "./goal-transfer-model";
export function loadGoalChoices(signal?:AbortSignal) {return requireCompletePages(loadGoals,{signal});}
export async function loadTransactionGoalEvents(group:Transaction,signal?:AbortSignal) {
  const events=await requireCompletePages(async(page,signal)=>{const r=await createFireflyClient().GET("/v1/transactions/{id}/piggy-bank-events",{params:{path:{id:group.id},query:{page,limit:50}},signal});if(!r.response.ok||!r.data)throw new AccountApiError(r.response.status,r.error);return mapPage(r.data,mapGoalEvent);},{signal});
  if(events.some(e=>!eventMatchesGroup(e,group)))throw new Error(goalTransferUnavailable);
  return events;
}
export async function loadGoalEvents(id:string,signal?:AbortSignal) {
  return requireCompletePages(async(page,signal)=>{const r=await createFireflyClient().GET("/v1/piggy-banks/{id}/events",{params:{path:{id},query:{page,limit:50}},signal});if(!r.response.ok||!r.data)throw new AccountApiError(r.response.status,r.error);return mapPage(r.data,mapGoalEvent);},{signal});
}
export async function requireUnlinkedTransfer(group:Transaction) {
  if(!group.splits.some(s=>s.type==="transfer"))return;
  let events;try{events=await loadTransactionGoalEvents(group);}catch{throw new Error(goalTransferUnavailable);}
  if(events.length)throw new Error(goalTransferReadOnly);
}
