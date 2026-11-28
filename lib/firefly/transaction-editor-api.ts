import { createFireflyClient } from "./client";
import { AccountApiError } from "./accounts-api";
import { createBody, updateBody, EditorFieldError, type EditorForm } from "./transaction-editor-model";
import { loadTransaction } from "./transactions-api";
import { mapSingle, mapTransaction, type Account, type Transaction } from "./mappers";
import { loadSubscription } from "./subscriptions-api";
import { AUTO_SUBSCRIPTION, confirmedSubscriptionLinks } from "./subscription-link-model";
export async function saveTransaction(v:EditorForm,accounts:Account[],original?:Transaction) {
  const client=createFireflyClient();
  if(original){const current=await loadTransaction(original.id);if(JSON.stringify(current)!==JSON.stringify(original))throw new Error("This transaction changed since you opened it. Close and reopen it before saving.");}
  // Construct and validate before any write; recheck new links against the live subscription.
  const update=original?updateBody(v,accounts,original):undefined;
  const create=original?undefined:createBody(v,accounts);
  if(v.type==="withdrawal"){
    const loaded=new Map<string,Awaited<ReturnType<typeof loadSubscription>>>();
    for(const [i,s] of v.splits.entries()){
      const id=s.subscriptionId;
      if(!id||id===AUTO_SUBSCRIPTION||id===original?.splits[i].subscription.id)continue;
      let bill=loaded.get(id);
      if(!bill){try{bill=await loadSubscription(id);loaded.set(id,bill);}catch{throw new EditorFieldError(`splits.${i}.subscriptionId`,"The selected subscription could not be verified. Refresh the options before saving.");}}
      if(bill.id!==id||!bill.currency.code||bill.currency.code!==accounts.find(a=>a.id===s.assetId)?.currency.code)throw new EditorFieldError(`splits.${i}.subscriptionId`,"Choose a subscription in the expense currency.");
    }
  }
  const r=original?await client.PUT("/v1/transactions/{id}",{params:{path:{id:original.id}},body:update!}):await client.POST("/v1/transactions",{body:create!});
  if(!r.response.ok)throw new AccountApiError(r.response.status,r.error);
  // A successful write must never be retried automatically if read-back fails.
  if(v.type!=="withdrawal"||(!original&&v.splits.every(s=>s.subscriptionId===AUTO_SUBSCRIPTION)))return;
  try{
    const id=original?.id??mapSingle(r.data,mapTransaction).id;
    const saved=await loadTransaction(id);
    if(!confirmedSubscriptionLinks(v,saved,original))return "Firefly III saved the transaction, but the requested subscription link differs. Reopen the existing transaction to inspect it; do not create another payment.";
  }catch{
    return "The transaction was accepted, but its subscription link could not be confirmed. Check the existing transaction before making another payment.";
  }
}
export async function descriptionSuggestions(query:string,signal?:AbortSignal){
  const r=await createFireflyClient().GET("/v1/autocomplete/transactions",{params:{query:{query,limit:10}},signal});
  if(!r.response.ok)throw new AccountApiError(r.response.status,r.error);
  return [...new Set((r.data??[]).map(x=>x.description??x.name).filter((x):x is string=>typeof x==="string"&&!!x))];
}
