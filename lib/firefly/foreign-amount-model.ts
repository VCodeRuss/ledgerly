import type { Currency, TransactionSplit } from "./mappers";
import { transferAmountError } from "./transfer-model";

type Draft = { foreignCode: string; foreignAmount: string };
type Prior = Pick<TransactionSplit,"foreignAmount"|"foreignCurrency">;
export function sameAmount(a: string | null, b: string | null): boolean {
  if(a===null||b===null)return a===b;
  const normalize=(s:string)=>{const [whole,fraction=""]=s.split(".");return `${whole.replace(/^0+(?=\d)/,"")}.${fraction.replace(/0+$/,"")}`;};
  return /^\d+(?:\.\d+)?$/.test(a)&&/^\d+(?:\.\d+)?$/.test(b)&&normalize(a)===normalize(b);
}
export function foreignPairError(draft:Draft,native:string,places:number|null,currencies:Currency[],old?:Prior):{field:keyof Draft|"amount";message:string}|null {
  const code=draft.foreignCode;
  const prior=old?.foreignCurrency.code;
  const hadPair=!!prior||old?.foreignAmount!=null;
  if(hadPair&&(!prior||old?.foreignAmount==null))return {field:"foreignCode",message:"The saved original amount or currency is missing. Review this transaction in Firefly III."};
  if(hadPair&&code!==prior)return {field:"foreignCode",message:"Removing or changing a saved original currency is not supported. Review it in Firefly III."};
  if(!code)return draft.foreignAmount?{field:"foreignCode",message:"Choose the original currency."}:null;
  if(code===native)return {field:"foreignCode",message:"Choose a currency different from the account currency."};
  if(hadPair&&sameAmount(draft.foreignAmount,old!.foreignAmount))return null;
  const selected=currencies.find(c=>c.code===code&&c.enabled===true);
  if(!selected)return {field:"foreignCode",message:"Choose an enabled original currency."};
  // New pair writes are limited to the two-decimal precision covered by the live probe.
  if(places!==2||selected.decimalPlaces!==2)return {field:"foreignCode",message:"New foreign amounts currently require two-decimal currencies. Use Firefly III for other precision."};
  const error=transferAmountError(draft.foreignAmount,selected.decimalPlaces);
  return error?{field:"foreignAmount",message:error}:null;
}
export function foreignPairChanged(next:{foreign_amount?:string|null;foreign_currency_code?:string|null},old:Prior):boolean {
  return (next.foreign_currency_code??null)!==(old.foreignCurrency.code??null)||!sameAmount(next.foreign_amount??null,old.foreignAmount);
}

/** Confirm all native/foreign pairs (including untouched siblings) after an accepted write. */
export function confirmedForeignPairs(
  type: "withdrawal"|"deposit",
  expected: readonly (Draft & {amount:string;assetId:string;nativeCode:string|null})[],
  saved: {id:string;splits:TransactionSplit[]},
  original?: {id:string;splits:TransactionSplit[]},
): boolean {
  if(saved.splits.length!==expected.length||original&&(saved.id!==original.id||original.splits.length!==expected.length))return false;
  const ids=saved.splits.map(s=>s.journalId);
  if(ids.some(id=>!id)||new Set(ids).size!==ids.length)return false;
  return expected.every((s,i)=>{
    const current=original?saved.splits.find(x=>x.journalId===original.splits[i].journalId):saved.splits[i];
    return !!current&&current.type===type&&(type==="deposit"?current.destination.id:current.source.id)===s.assetId&&!!s.nativeCode&&current.currency.code===s.nativeCode&&sameAmount(current.amount,s.amount)&&current.foreignCurrency.code===(s.foreignCode||null)&&sameAmount(current.foreignAmount,s.foreignCode?s.foreignAmount:null);
  });
}
