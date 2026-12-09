import { loadGoal } from "./goals-api";
import { eligibleGoal, expectedAllocation, confirmedGoalTransfer } from "./goal-transfer-model";
import { loadGoalEvents, loadTransactionGoalEvents, requireUnlinkedTransfer } from "./goal-transfer-api";
import { confirmedForeignPairs } from "./foreign-amount-model";
import { createFireflyClient } from "./client";
import { AccountApiError, loadAccount } from "./accounts-api";
import { createBody, updateBody, cashVerificationRequired, confirmedCashPeers, EditorFieldError, type EditorForm } from "./transaction-editor-model";
import { loadTransaction, loadTransactionOptions } from "./transactions-api";
import { accountGroup, isTransactionAsset } from "./accounts-model";
import { mapSingle, mapTransaction, type Account, type Transaction, type Currency } from "./mappers";
import { loadSubscription } from "./subscriptions-api";
import { AUTO_SUBSCRIPTION, confirmedSubscriptionLinks } from "./subscription-link-model";
export async function saveTransaction(v:EditorForm,accounts:Account[],original?:Transaction,currencies:Currency[]=[],clone=false) {
  const client=createFireflyClient();
  if(original){const current=await loadTransaction(original.id);if(JSON.stringify(current)!==JSON.stringify(original))throw new Error("This transaction changed since you opened it. Close and reopen it before saving.");await requireUnlinkedTransfer(current);}
  // Construct and validate before any write; recheck new links against the live subscription.
  const update=original?updateBody(v,accounts,original,currencies):undefined;
  if(clone&&!original){
    const fresh=await loadTransactionOptions();
    for(const s of v.splits){
      const ids=[s.assetId,...(v.type==="transfer"?[s.counterparty]:[])];
      for(const id of ids){const before=accounts.find(a=>a.id===id),after=fresh.accounts.find(a=>a.id===id);if(!before||!after||after.active===false||!isTransactionAsset(before.type)||!isTransactionAsset(after.type)||after.currency.code!==before.currency.code||after.currency.decimalPlaces!==before.currency.decimalPlaces)throw new Error("A selected account changed. Reopen the clone before saving.");}
      if(v.type!=="transfer"&&!s.cashPeer){
        const kind=v.type==="deposit"?"revenue":"expense";
        const before=accounts.filter(a=>a.name===s.counterparty&&accountGroup(a.type)===kind);
        const after=fresh.accounts.filter(a=>a.name===s.counterparty&&accountGroup(a.type)===kind);
        if(before.length>1||after.length>1||before[0]?.id!==after[0]?.id||after[0]?.active===false)throw new Error("A selected counterparty changed. Reopen the clone before saving.");
      }
    }
    accounts=fresh.accounts.filter(a=>a.active!==false);currencies=fresh.currencies;
  }
  const create=original?undefined:createBody(v,accounts,currencies);
  if(clone&&create){create.apply_rules=false;create.fire_webhooks=false;}
  let beforeGoal: Awaited<ReturnType<typeof loadGoal>> | undefined;
  if(!original&&v.goalId){
    const s=v.splits[0];
    const [goal,source,destination]=await Promise.all([loadGoal(v.goalId),loadAccount(s.assetId),loadAccount(s.counterparty)]);
    if(goal.id!==v.goalId||source.id!==s.assetId||destination.id!==s.counterparty||create?.transactions[0].currency_code!==goal.currency.code||!eligibleGoal(goal,source,destination))throw new EditorFieldError("goalId","Choose an active goal linked only to the destination account in the transfer currency.");
    try{expectedAllocation(goal,s.amount);}catch{throw new EditorFieldError("goalId","Check the goal allocation, remaining target and transfer amount.");}
    beforeGoal=goal;
  }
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
  if(beforeGoal){
    const warning="Firefly III accepted the transfer, but its goal allocation could not be confirmed. Inspect the existing transfer and goal before retrying; do not create a duplicate.";
    try{const id=mapSingle(r.data,mapTransaction).id;const saved=await loadTransaction(id);const [events,goalEvents,after]=await Promise.all([loadTransactionGoalEvents(saved),loadGoalEvents(beforeGoal.id),loadGoal(beforeGoal.id)]);const s=v.splits[0];return saved.id===id&&confirmedGoalTransfer(saved,events,goalEvents,beforeGoal,after,s.amount,s.assetId,s.counterparty)?undefined:warning;}catch{return warning;}
  }
  const verifySubscription=v.type==="withdrawal"&&(!!original||v.splits.some(s=>s.subscriptionId!==AUTO_SUBSCRIPTION));
  const verifyForeign=v.type!=="transfer"&&v.splits.some(s=>!!s.foreignCode);
  const verifyCash=cashVerificationRequired(v,original);
  const cashWarning="Firefly III accepted the transaction, but the saved cash or named counterparty could not be confirmed. Reopen the existing transaction to inspect it; do not create a duplicate.";
  if(!verifySubscription&&!verifyForeign&&!verifyCash)return;
  try{
    const id=original?.id??mapSingle(r.data,mapTransaction).id;
    const saved=await loadTransaction(id);
    if(verifyCash&&(saved.id!==id||!confirmedCashPeers(v,accounts,saved,original)))return cashWarning;
    if(verifyForeign&&v.type!=="transfer"&&!confirmedForeignPairs(v.type,v.splits.map(s=>({...s,nativeCode:accounts.find(a=>a.id===s.assetId)?.currency.code??null})),saved,original))return "Firefly III accepted the transaction, but the saved amounts or currencies differ. Reopen the existing transaction to inspect it; do not create a duplicate.";
    if(verifySubscription&&!confirmedSubscriptionLinks(v,saved,original))return "Firefly III saved the transaction, but the requested subscription link differs. Reopen the existing transaction to inspect it; do not create another payment.";
  }catch{
    if(verifyCash)return cashWarning;
    return verifyForeign?"The transaction was accepted, but its saved amounts could not be confirmed. Check the existing transaction before retrying; do not create a duplicate.":"The transaction was accepted, but its subscription link could not be confirmed. Check the existing transaction before making another payment.";
  }
}
export async function descriptionSuggestions(query:string,signal?:AbortSignal){
  const r=await createFireflyClient().GET("/v1/autocomplete/transactions",{params:{query:{query,limit:10}},signal});
  if(!r.response.ok)throw new AccountApiError(r.response.status,r.error);
  return [...new Set((r.data??[]).map(x=>x.description??x.name).filter((x):x is string=>typeof x==="string"&&!!x))];
}
