import { numericGoalId } from "./goal-transfer-model";
import { foreignPairError, foreignPairChanged, sameAmount } from "./foreign-amount-model";
import { referenceForm, referenceError, referencePatch } from "./transaction-references";
import { groupMutationRestriction, liabilityMovement } from "./transaction-status";
import { z } from "zod";
import type { components } from "./generated/schema";
import type { Account, Transaction, Category, Currency } from "./mappers";
import { mapTransaction } from "./mappers";
import { decimalString, compareDecimal } from "../money/decimal";
import { accountGroup, isCashAccount, isTransactionAsset, localDay } from "./accounts-model";
import { searchQuery, type Filters } from "./transactions-model";
import type { Page } from "./mappers/read";
import { transferAmountError } from "./transfer-model";
import { AUTO_SUBSCRIPTION, validSubscriptionChoice, explicitSubscriptionChoice, subscriptionPatch } from "./subscription-link-model";

const positive = z.string().trim().regex(/^\d+(?:\.\d+)?$/, "Enter a decimal amount without commas.").refine(v => /^\d+(?:\.\d+)?$/.test(v) && compareDecimal(v,"0") > 0, "Enter an amount greater than zero.");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.").refine(v => { const d = new Date(`${v}T12:00:00Z`); return !isNaN(d.getTime()) && d.toISOString().slice(0,10) === v; }, "Choose a valid date.");
export const editorSchema = z.object({ type: z.enum(["withdrawal","deposit","transfer"]), title:z.string().trim().max(1000), goalId:z.string().optional(), splits:z.array(z.object({ amount:positive, description:z.string().trim().min(1,"Enter a description.").max(1000), date:day, assetId:z.string().min(1,"Choose an account."), counterparty:z.string().trim().max(255),cashPeer:z.boolean().optional(), category:z.string().trim().max(255), budgetId:z.string().regex(/^(?:[1-9]\d*)?$/,"Choose a budget."), tags:z.array(z.string().min(1).max(255)), notes:z.string(), internal_reference:z.string(), external_id:z.string(), external_url:z.string(), interest_date:z.string(), book_date:z.string(), process_date:z.string(), due_date:z.string(), payment_date:z.string(), invoice_date:z.string(), foreignAmount:z.string(), foreignCode:z.string(), subscriptionId:z.string().refine(validSubscriptionChoice,"Choose a subscription.") })).min(1).max(50) }).superRefine((v,ctx)=>{if(v.splits.length>1&&!v.title)ctx.addIssue({code:"custom",path:["title"],message:"Enter a title for the split group."});v.splits.forEach((s,i)=>{if(s.cashPeer?(v.type==="transfer"||!!s.counterparty):!s.counterparty)ctx.addIssue({code:"custom",path:["splits",i,"counterparty"],message:"Choose or enter the other account."});});});
export type EditorForm = z.infer<typeof editorSchema>;
export type EditorSplit = EditorForm["splits"][number];
export type TxKind = EditorForm["type"];
export function blankSplit(assetId="",date=localDay()):EditorSplit {return {amount:"",description:"",date,assetId,counterparty:"",cashPeer:false,category:"",budgetId:"",tags:[],notes:"",...referenceForm(),foreignAmount:"",foreignCode:"",subscriptionId:AUTO_SUBSCRIPTION};}
export function editRestriction(group: Transaction, accounts: Account[] = []): string | null {
  const restriction = groupMutationRestriction(group);
  if (restriction) return restriction;
  if (group.splits.some(s => liabilityMovement(s) || accounts.some(a => accountGroup(a.type) === "liability" && (a.id === s.source.id || a.id === s.destination.id)))) return "Existing liability movements must be edited in Firefly III.";
  if (group.splits.some(s => s.type !== group.splits[0].type || !s.currency.code)) return "This group cannot be edited here. Review its types and currencies in Firefly III.";
  return null;
}
export function canEdit(group: Transaction, accounts: Account[] = []) { return editRestriction(group, accounts) === null; }
/** Clean editable decimal strings without rounding or converting to a JS number. */
export function editableAmount(value: string, decimalPlaces: number | null): string {
  if (value === "") return value;
  const [whole, fraction = ""] = decimalString(value).split(".");
  const places = decimalPlaces !== null && Number.isInteger(decimalPlaces) && decimalPlaces >= 0 && decimalPlaces <= 20 ? decimalPlaces : 2;
  const digits = fraction.replace(/0+$/, "").padEnd(places, "0");
  return digits ? `${whole}.${digits}` : whole;
}
export function formFromGroup(group:Transaction):EditorForm {if(!canEdit(group))throw new Error("This group requires the original Firefly III editor.");return {type:group.splits[0].type as TxKind,title:group.title??"",splits:group.splits.map(s=>({amount:editableAmount(s.amount,s.currency.decimalPlaces),description:s.description,date:s.date.slice(0,10),assetId:(s.type==="deposit"?s.destination.id:s.source.id)??"",cashPeer:s.type!=="transfer"&&isCashAccount(s.type==="deposit"?s.sourceType:s.destinationType),counterparty:s.type==="transfer"?s.destination.id??"":s.type==="deposit"?(isCashAccount(s.sourceType)?"":s.source.name??""):(isCashAccount(s.destinationType)?"":s.destination.name??""),category:s.category.name??"",budgetId:s.budget.id??"",tags:[...s.tags],notes:s.notes??"",...referenceForm(s.references),foreignAmount:editableAmount(s.foreignAmount??"",s.foreignCurrency.decimalPlaces),foreignCode:s.type==="transfer"?"":s.foreignCurrency.code??"",subscriptionId:s.subscription.id??""}))};}
/** Build a new, unlinked draft; never reuse IDs or external references. */
export function cloneForm(group:Transaction, accounts:Account[], currencies:Currency[], date=localDay()):EditorForm {
  if(!canEdit(group,accounts))throw new Error("This transaction cannot be cloned here.");
  const active=accounts.filter(a=>a.active!==false);
  for(const s of group.splits){
    const asset=active.find(a=>a.id===(s.type==="deposit"?s.destination.id:s.source.id)&&isTransactionAsset(a.type));
    const peer=s.type==="deposit"?s.source:s.destination;
    const cashPeer=s.type!=="transfer"&&isCashAccount(s.type==="deposit"?s.sourceType:s.destinationType);
    const others=cashPeer?[]:active.filter(a=>s.type==="transfer"?a.id===peer.id&&isTransactionAsset(a.type):a.name===peer.name&&accountGroup(a.type)===(s.type==="deposit"?"revenue":"expense"));
    if(!asset||asset.currency.code!==s.currency.code||!cashPeer&&(others.length!==1||others[0].id!==peer.id))throw new Error("A source account is unavailable or ambiguous. Review this transaction in Firefly III.");
    if(s.type==="transfer"&&others[0].currency.code!==(s.foreignCurrency.code??s.currency.code))throw new Error("The transfer currency no longer matches its accounts.");
  }
  const draft=formFromGroup(group);
  const result={...draft,goalId:"",splits:draft.splits.map(s=>({...s,date,budgetId:"",subscriptionId:"",...referenceForm()}))};
  const parsed=editorSchema.parse(result);
  createBody(parsed,active,currencies); // apply existing amount, foreign currency and split validation
  return parsed;
}
export function accountChoices(accounts:Account[],group?:Transaction){const used=new Set(group?.splits.flatMap(s=>[s.source.id,s.destination.id])??[]);return accounts.filter(a=>a.active!==false||used.has(a.id));}
function dateTime(day:string,old?:string){if(old?.slice(0,10)===day)return old; const d=new Date(`${day}T12:00:00`);const offset=-d.getTimezoneOffset();const sign=offset<0?"-":"+";const hours=String(Math.floor(Math.abs(offset)/60)).padStart(2,"0");const mins=String(Math.abs(offset)%60).padStart(2,"0");return `${day}T12:00:00${sign}${hours}:${mins}`;}
export class EditorFieldError extends Error {constructor(public path:string,message:string){super(message);}}
type StoreSplit=components["schemas"]["TransactionSplitStore"];
export function splitBody(v:EditorForm, i:number, accounts:Account[], original?:Transaction,currencies:Currency[]=[]):StoreSplit {
  const s=v.splits[i];const old=original?.splits[i];const asset=accounts.find(a=>a.id===s.assetId&&isTransactionAsset(a.type));
  const fail=(field:string,msg:string):never=>{throw new EditorFieldError(`splits.${i}.${field}`,msg);};
  if(s.cashPeer?(v.type==="transfer"||!!s.counterparty):!s.counterparty.trim())return fail("counterparty","Choose or enter the other account.");
  const metadataError=referenceError(s,old?.references);
  if(metadataError)return fail(metadataError.field,metadataError.message);
  if(!asset?.currency.code) return fail("assetId","Choose an asset account with a currency.");
  const currency=asset.currency.code;
  if(!validSubscriptionChoice(s.subscriptionId))return fail("subscriptionId","Choose a subscription.");
  if(v.type!=="withdrawal"&&explicitSubscriptionChoice(s.subscriptionId)&&s.subscriptionId!==""&&s.subscriptionId!==old?.subscription.id)return fail("subscriptionId","Only expenses can be linked to a subscription.");
  if(old&&v.type==="withdrawal"&&s.subscriptionId===AUTO_SUBSCRIPTION)return fail("subscriptionId","Choose an explicit subscription or No subscription when editing.");
  const other=v.type==="transfer"?accounts.find(a=>a.id===s.counterparty&&isTransactionAsset(a.type)):accounts.find(a=>a.name===s.counterparty&&accountGroup(a.type)===(v.type==="deposit"?"revenue":"expense"));
  if(v.type==="transfer"&&(!other?.currency.code||other.id===asset.id))return fail("counterparty","Choose a different destination asset account.");
  if(old&&old.currency.code!==currency)return fail("assetId","Changing the existing transaction currency is not supported here.");
  const foreignCode=v.type==="transfer"?(other?.currency.code!==currency?other?.currency.code:null):s.foreignCode||null;
  if(foreignCode&&(!/^\d+(?:\.\d+)?$/.test(s.foreignAmount)||compareDecimal(s.foreignAmount,"0")<=0))return fail("foreignAmount","Enter the amount in the other currency.");
  if(v.type==="transfer"&&old?.foreignCurrency.code&&foreignCode!==old.foreignCurrency.code)return fail("counterparty","Changing the foreign currency is not supported here.");
  if(v.type!=="transfer"){
    const error=foreignPairError(s,currency,asset.currency.decimalPlaces,currencies,old);
    if(error)return fail(error.field,error.message);
    if(foreignCode&&(!old||foreignPairChanged({foreign_amount:s.foreignAmount,foreign_currency_code:foreignCode},old)||compareDecimal(s.amount,old.amount)!==0)){
      const nativeError=transferAmountError(s.amount,asset.currency.decimalPlaces);
      if(nativeError)return fail("amount",nativeError);
    }
  }
  if(v.type==="transfer"){
    if(old && (foreignCode??null)!==(old.foreignCurrency.code??null))return fail("counterparty","Changing an existing transfer's currency pair is not supported. Use Firefly III.");
    if(old && ((old.foreignAmount!==null)!==!!old.foreignCurrency.code))return fail("foreignAmount","The received amount or currency is missing. Use Firefly III to review this transfer.");
    if(!foreignCode && s.foreignAmount) return fail("foreignAmount","Clear the received amount before saving a same-currency transfer.");
    if(foreignCode){
      const sourceError=transferAmountError(s.amount,asset.currency.decimalPlaces);
      if(sourceError)return fail("amount",sourceError);
      const destinationError=transferAmountError(s.foreignAmount,other?.currency.decimalPlaces??null);
      if(destinationError)return fail("foreignAmount",destinationError);
      if(v.splits.length>1)return fail("foreignAmount","Cross-currency split transfers require the original Firefly III editor. Use a single transfer here.");
    }
  }
  // PR.1-R3 verified native empty-name resolution on create and update in both directions.
  // Use it consistently; never guess an internal account ID from a name or list order.
  const peer=s.cashPeer?{name:""}:other?{id:other.id}:{name:s.counterparty};
  const source=v.type==="deposit"?peer:{id:asset.id}; const destination=v.type==="deposit"?{id:asset.id}:peer;
  return {type:v.type, date:dateTime(s.date,old?.date), amount:decimalString(s.amount), description:s.description, currency_code:currency,
    ...("id" in source?{source_id:source.id}:{source_name:source.name}), ...("id" in destination?{destination_id:destination.id}:{destination_name:destination.name}),
    ...(foreignCode?{foreign_currency_code:foreignCode,foreign_amount:decimalString(s.foreignAmount)}:{}),
    ...(v.type==="withdrawal"&&s.subscriptionId&&s.subscriptionId!==AUTO_SUBSCRIPTION?{bill_id:s.subscriptionId}:{}), ...(s.category?{category_name:s.category}:{}), ...(v.type==="withdrawal"&&s.budgetId?{budget_id:s.budgetId}:{}), tags:s.tags, ...(s.notes?{notes:s.notes}:{}), ...referencePatch(s,old?.references,dateTime), reconciled:false};
}
export function createBody(v:EditorForm,accounts:Account[],currencies:Currency[]=[]):components["schemas"]["TransactionStore"] {
  const manual=v.type==="withdrawal"&&v.splits.some(s=>explicitSubscriptionChoice(s.subscriptionId));
  if(manual){const i=v.splits.findIndex(s=>s.subscriptionId===AUTO_SUBSCRIPTION);if(i!==-1)throw new EditorFieldError(`splits.${i}.subscriptionId`,"Select a subscription or No subscription for every split when choosing manually.");}
  const transactions=v.splits.map((_,i)=>splitBody(v,i,accounts,undefined,currencies));
  if(v.goalId){
    const source=accounts.find(a=>a.id===v.splits[0].assetId), destination=accounts.find(a=>a.id===v.splits[0].counterparty);
    if(v.type!=="transfer"||transactions.length!==1||!source?.currency.code||!destination?.currency.code||source.currency.code!==destination.currency.code||source.currency.decimalPlaces!==2||destination.currency.decimalPlaces!==2)throw new Error("Goal linking requires a single same-currency transfer between two-decimal asset accounts.");
    transactions[0].piggy_bank_id=numericGoalId(v.goalId);
  }
  return {error_if_duplicate_hash:true,apply_rules:!manual&&!v.goalId,fire_webhooks:!v.goalId,group_title:v.title||null,transactions};
}
export function updateBody(v:EditorForm,accounts:Account[],original:Transaction,currencies:Currency[]=[]):components["schemas"]["TransactionUpdate"] {
  if(v.goalId)throw new Error("Existing goal associations cannot be changed here.");
  if(!canEdit(original,accounts)||v.type!==original.splits[0].type||v.splits.length!==original.splits.length)throw new Error("This edit changes the structure of an existing group. Use Firefly III for that operation.");
  return {apply_rules:false,fire_webhooks:true,...(original.title||v.title?{group_title:v.title||null}:{}),transactions:v.splits.map((s,i)=>{
    const old=original.splits[i];const next=splitBody(v,i,accounts,original,currencies);
    // A cash peer reads as an empty payee or payer in the form. Compare peers by the
    // resolved ids and names so an unchanged cash peer is not rewritten to "(cash)".
    const oldPeerId=v.type==="deposit"?old.source.id:old.destination.id;
    const oldPeerName=v.type==="deposit"?old.source.name:old.destination.name;
    const oldPeerCash=v.type!=="transfer"&&isCashAccount(v.type==="deposit"?old.sourceType:old.destinationType);
    const peerUnchanged=v.type==="transfer"
      ?s.counterparty===oldPeerId
      :s.cashPeer?oldPeerCash:!oldPeerCash&&s.counterparty===oldPeerName;
    const fxChanged=v.type==="transfer"&&!!next.foreign_currency_code&&(compareDecimal(s.amount,old.amount)!==0||old.foreignAmount===null||compareDecimal(s.foreignAmount,old.foreignAmount)!==0||s.assetId!==old.source.id||s.counterparty!==old.destination.id);
    // Send only changed fields; preserve reconciliation, unchanged budget links, subscription links and other metadata.
    return {transaction_journal_id:old.journalId!,...(s.description!==old.description?{description:s.description}:{}),...(s.date!==old.date.slice(0,10)?{date:next.date}:{}),...(compareDecimal(s.amount,old.amount)!==0?{amount:next.amount,...(next.foreign_currency_code?{currency_code:next.currency_code}:{})}:{}),
      ...(s.assetId!==(v.type==="deposit"?old.destination.id:old.source.id)||!peerUnchanged?{source_id:next.source_id,source_name:next.source_name,destination_id:next.destination_id,destination_name:next.destination_name}:{}),
      ...(v.type==="withdrawal"?subscriptionPatch(s.subscriptionId,old.subscription.id):{}),...(s.category!==(old.category.name??"")?{category_name:s.category||null,category_id:null}:{}),...(v.type==="withdrawal"&&s.budgetId!==(old.budget.id??"")?{budget_id:s.budgetId||null}:{}),...(s.notes!==(old.notes??"")?{notes:s.notes||null}:{}),...referencePatch(s,old.references,dateTime),...(JSON.stringify(s.tags)!==JSON.stringify(old.tags)?{tags:s.tags}:{}),...(foreignPairChanged(next,old)?{foreign_amount:next.foreign_amount,foreign_currency_code:next.foreign_currency_code}:{}),...(fxChanged?{amount:next.amount,currency_code:next.currency_code,foreign_amount:next.foreign_amount,foreign_currency_code:next.foreign_currency_code}:{})};
  })};
}
/** Cash-related saves require independent confirmation; creation may reorder split journals. */
export function cashVerificationRequired(v:EditorForm, original?:Transaction):boolean {
  return v.type!=="transfer"&&(v.splits.some(s=>s.cashPeer)||!!original?.splits.some(s=>isCashAccount(v.type==="deposit"?s.sourceType:s.destinationType)));
}
export function confirmedCashPeers(v:EditorForm,accounts:Account[],saved:Transaction,original?:Transaction):boolean {
  if(saved.splits.length!==v.splits.length||original&&saved.id!==original.id)return false;
  const journalIds=saved.splits.map(s=>s.journalId);
  if(journalIds.some(id=>!id)||new Set(journalIds).size!==journalIds.length)return false;
  const remaining=[...saved.splits];
  for(const [i,draft] of v.splits.entries()){
    const prior=original?.splits[i];
    const deposit=v.type==="deposit";
    const oldCash=!!prior&&isCashAccount(deposit?prior.sourceType:prior.destinationType);
    const expectedAsset=accounts.find(a=>a.id===draft.assetId);
    const matches=remaining.findIndex(actual=>{
      if(prior&&actual.journalId!==prior.journalId)return false;
      if(actual.type!==v.type||!sameAmount(actual.amount,draft.amount)||actual.currency.code!==expectedAsset?.currency.code||actual.date.slice(0,10)!==draft.date||actual.description!==draft.description||(deposit?actual.destination.id:actual.source.id)!==draft.assetId)return false;
      const peer=deposit?actual.source:actual.destination;
      const type=deposit?actual.sourceType:actual.destinationType;
      if(draft.cashPeer)return !!peer.id&&isCashAccount(type)&&(!oldCash||peer.id===(deposit?prior?.source.id:prior?.destination.id));
      if(isCashAccount(type)||!peer.id)return false;
      const expected=accounts.find(a=>a.name===draft.counterparty&&accountGroup(a.type)===(deposit?"revenue":"expense"));
      // Preserve an unchanged named peer by its original identity, even if account choices have changed.
      const oldPeer=deposit?prior?.source:prior?.destination;
      return oldPeer&&!oldCash&&oldPeer.name===draft.counterparty?peer.id===oldPeer.id:expected?peer.id===expected.id:peer.name===draft.counterparty;
    });
    if(matches<0)return false;
    remaining.splice(matches,1);
  }
  return remaining.length===0;
}
export function previewGroup(v:EditorForm,accounts:Account[],categories:Category[],id:string,original?:Transaction,currencies:Currency[]=[]):Transaction {
  const splits=v.splits.map((s,i)=>{const b=splitBody(v,i,accounts,original,currencies);const old=original?.splits[i];const a=accounts.find(a=>a.id===s.assetId);const src=accounts.find(a=>a.id===b.source_id);const dst=accounts.find(a=>a.id===b.destination_id);const cash=s.cashPeer&&old&&isCashAccount(v.type==="deposit"?old.sourceType:old.destinationType)?(v.type==="deposit"?old.source:old.destination):undefined;const cat=categories.find(c=>c.name===s.category);const originalCurrency=currencies.find(c=>c.code===b.foreign_currency_code)??old?.foreignCurrency;return {transaction_journal_id:old?.journalId??null,type:v.type,date:b.date,description:b.description,amount:b.amount,currency_code:b.currency_code,currency_symbol:a?.currency.symbol,currency_decimal_places:a?.currency.decimalPlaces,foreign_amount:b.foreign_amount??null,foreign_currency_code:b.foreign_currency_code??null,foreign_currency_symbol:v.type==="transfer"?dst?.currency.symbol:originalCurrency?.symbol,foreign_currency_decimal_places:v.type==="transfer"?dst?.currency.decimalPlaces:originalCurrency?.decimalPlaces,source_id:s.cashPeer&&v.type==="deposit"?cash?.id:b.source_id,source_name:s.cashPeer&&v.type==="deposit"?cash?.name??"Cash account":src?.name??b.source_name,source_type:s.cashPeer&&v.type==="deposit"?"Cash account":undefined,destination_id:s.cashPeer&&v.type==="withdrawal"?cash?.id:b.destination_id,destination_name:s.cashPeer&&v.type==="withdrawal"?cash?.name??"Cash account":dst?.name??b.destination_name,destination_type:s.cashPeer&&v.type==="withdrawal"?"Cash account":undefined,category_id:cat?.id,category_name:s.category||null,budget_id:v.type==="withdrawal"?(s.budgetId||null):old?.budget.id,budget_name:old?.budget.id===s.budgetId?old?.budget.name:null,bill_id:v.type==="withdrawal"?(s.subscriptionId===AUTO_SUBSCRIPTION?null:s.subscriptionId||null):old?.subscription.id,bill_name:old?.subscription.id===s.subscriptionId?old?.subscription.name:null,tags:s.tags,notes:s.notes,...old?.references,...referencePatch(s,old?.references,dateTime),reconciled:false};});
  return mapTransaction({type:"transactions",id,attributes:{group_title:v.title||null,transactions:splits}});
}
export function optimisticPages(pages:Page<Transaction>[],filters:Filters,id:string,preview:Transaction|null, editing=false) {
  const existing=pages.some(p=>p.items.some(g=>g.id===id));
  // Never guess whether a changed group matches Firefly's search operators.
  if(preview&&(searchQuery(filters)||(editing&&!existing)))return pages;
  const matches=preview?.splits.some(s=>(!filters.start||s.date.slice(0,10)>=filters.start)&&(!filters.end||s.date.slice(0,10)<=filters.end));
  return pages.map((p,i)=>({...p,items:[...(i===0&&preview&&matches?[preview]:[]),...p.items.filter(g=>g.id!==id)]})).map((p,i)=>!existing&&!preview?pages[i]:p);
}
