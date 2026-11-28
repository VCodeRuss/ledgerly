import type { Transaction } from "./mappers";
import type { EditorForm } from "./transaction-editor-model";

/** Auto is a UI-only choice. Never submit it as a bill ID. */
export const AUTO_SUBSCRIPTION = "auto";
export function validSubscriptionChoice(value: string) {
  return value === AUTO_SUBSCRIPTION || value === "" || /^[1-9]\d*$/.test(value);
}
export function explicitSubscriptionChoice(value: string) { return value !== AUTO_SUBSCRIPTION; }
export function subscriptionPatch(choice: string, previous: string | null): {bill_id?: string | null} {
  if (!validSubscriptionChoice(choice) || choice === AUTO_SUBSCRIPTION) throw new Error("Invalid subscription selection.");
  return choice === (previous ?? "") ? {} : {bill_id:choice || null};
}
/** Compare journal IDs for existing transactions. New splits retain request order. */
export function confirmedSubscriptionLinks(v: EditorForm, saved: Transaction, original?: Transaction): boolean {
  if (v.type !== "withdrawal") return true;
  if (saved.splits.length !== v.splits.length || saved.splits.some(s=>s.type!=="withdrawal")) return false;
  return v.splits.every((s,i)=>{
    if(s.subscriptionId===AUTO_SUBSCRIPTION) return !original;
    const current=original ? saved.splits.find(x=>x.journalId===original.splits[i].journalId) : saved.splits[i];
    return !!current && current.subscription.id===(s.subscriptionId||null);
  });
}
