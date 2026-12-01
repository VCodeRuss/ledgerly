import { record, text, optionalText } from "./mappers/read";
import type { Transaction } from "./mappers";
import type { components } from "./generated/schema";
import { groupMutationRestriction } from "./transaction-status";

export function linkId(value: unknown): string {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) throw new TypeError("Invalid link identity");
  return value;
}
export function mapLinkType(raw: unknown) {
  const r=record(raw), a=record(r.attributes);
  // Firefly's documented and observed serializers may use different resource casing.
  if (r.type!=="link_types"&&r.type!=="linkTypes") throw new TypeError("Invalid link type resource");
  return {id:linkId(r.id),name:text(a.name),inward:text(a.inward),outward:text(a.outward)};
}
export function mapTransactionLink(raw: unknown) {
  const r=record(raw), a=record(r.attributes);
  if(r.type!=="transaction_links"&&r.type!=="transactionLinks")throw new TypeError("Invalid transaction link resource");
  const link={id:linkId(r.id),typeId:linkId(a.link_type_id),inwardId:linkId(a.inward_id),outwardId:linkId(a.outward_id),notes:optionalText(a.notes)};
  if(link.inwardId===link.outwardId)throw new TypeError("Invalid link endpoints");
  return link;
}
export type TransactionLink = ReturnType<typeof mapTransactionLink>;
export type LinkType = ReturnType<typeof mapLinkType>;
export type JournalSelection = {groupId:string;journalId:string};
export function journalSelection(group:Transaction,journalId:string):JournalSelection {
  if(groupMutationRestriction(group)||group.splits.filter(s=>s.journalId===journalId).length!==1)throw new Error("This transaction cannot be linked here.");
  return {groupId:linkId(group.id),journalId:linkId(journalId)};
}
export function relatedJournal(link:TransactionLink,journalId:string) {
  if(link.inwardId===journalId)return {other:link.outwardId,direction:"inward" as const};
  if(link.outwardId===journalId)return {other:link.inwardId,direction:"outward" as const};
  throw new Error("The link does not belong to this entry.");
}
export function linkBody(current:JournalSelection,target:JournalSelection,type:LinkType,direction:"inward"|"outward",notes:string,existing:TransactionLink[]):components["schemas"]["TransactionLinkStore"] {
  linkId(current.groupId);linkId(target.groupId);linkId(current.journalId);linkId(target.journalId);
  if(current.groupId===target.groupId||current.journalId===target.journalId)throw new Error("Choose a different transaction group.");
  if(direction!=="inward"&&direction!=="outward")throw new Error("Choose a link direction.");
  if(existing.some(l=>relatedJournal(l,current.journalId).other===target.journalId))throw new Error("These entries are already linked.");
  return {link_type_id:linkId(type.id),inward_id:direction==="inward"?current.journalId:target.journalId,outward_id:direction==="inward"?target.journalId:current.journalId,...(notes.trim()?{notes:notes.trim()}:{})};
}
export function linkMatches(link:TransactionLink,body:components["schemas"]["TransactionLinkStore"]) {
  return link.typeId===body.link_type_id&&link.inwardId===body.inward_id&&link.outwardId===body.outward_id&&(link.notes??"")===(body.notes??"");
}
export function sameLink(a:TransactionLink,b:TransactionLink) {
  return a.id===b.id&&a.typeId===b.typeId&&a.inwardId===b.inwardId&&a.outwardId===b.outwardId&&a.notes===b.notes;
}
