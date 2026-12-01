import { createFireflyClient } from "./client";
import { AccountApiError } from "./accounts-api";
import { mapPage, mapSingle } from "./mappers/read";
import { requireCompletePages } from "./pagination";
import { loadTransaction } from "./transactions-api";
import { journalSelection, linkBody, linkMatches, mapLinkType, mapTransactionLink, relatedJournal, sameLink, type JournalSelection, type LinkType, type TransactionLink } from "./transaction-links-model";
function checked(data:unknown,error:unknown,response:Response) {
  if(!response.ok||data===undefined)throw new AccountApiError(response.status,error);
  return data;
}
export async function loadLinkTypes(signal?:AbortSignal) {
  return requireCompletePages(async(page,signal)=>{const r=await createFireflyClient().GET("/v1/link-types",{params:{query:{page,limit:50}},signal});return mapPage(checked(r.data,r.error,r.response),mapLinkType);},{signal});
}
export async function loadJournalLinks(journalId:string,signal?:AbortSignal) {
  const links=await requireCompletePages(async(page,signal)=>{const r=await createFireflyClient().GET("/v1/transaction-journals/{id}/links",{params:{path:{id:journalId},query:{page,limit:50}},signal});return mapPage(checked(r.data,r.error,r.response),mapTransactionLink);},{signal});
  for(const link of links)relatedJournal(link,journalId);
  return links;
}
async function readLink(id:string) {
  const r=await createFireflyClient().GET("/v1/transaction-links/{id}",{params:{path:{id}}});
  const link=mapSingle(checked(r.data,r.error,r.response),mapTransactionLink);
  if(link.id!==id)throw new Error("The link changed. Refresh and review it again.");
  return link;
}
async function verifyJournal(selection:JournalSelection) {
  const group=await loadTransaction(selection.groupId);
  if(group.id!==selection.groupId)throw new Error("The transaction changed. Refresh and review it again.");
  return journalSelection(group,selection.journalId);
}
export async function createTransactionLink(current:JournalSelection,target:JournalSelection,type:LinkType,direction:"inward"|"outward",notes:string) {
  await Promise.all([verifyJournal(current),verifyJournal(target)]);
  const [types,existing]=await Promise.all([loadLinkTypes(),loadJournalLinks(current.journalId)]);
  const latest=types.find(t=>t.id===type.id);
  if(!latest||latest.name!==type.name||latest.inward!==type.inward||latest.outward!==type.outward)throw new Error("The link type changed. Refresh and review it again.");
  const body=linkBody(current,target,latest,direction,notes,existing);
  const r=await createFireflyClient().POST("/v1/transaction-links",{body});
  const returned=mapSingle(checked(r.data,r.error,r.response),mapTransactionLink);
  const [saved,from,to]=await Promise.all([readLink(returned.id),loadJournalLinks(current.journalId),loadJournalLinks(target.journalId)]);
  if(!linkMatches(saved,body)||!from.some(l=>sameLink(l,saved))||!to.some(l=>sameLink(l,saved)))throw new Error("The new link could not be confirmed. Refresh before retrying.");
}
export async function removeTransactionLink(current:JournalSelection,target:JournalSelection,original:TransactionLink) {
  await Promise.all([verifyJournal(current),verifyJournal(target)]);
  if(relatedJournal(original,current.journalId).other!==target.journalId)throw new Error("The link changed. Refresh and review it again.");
  const latest=await readLink(original.id);
  if(!sameLink(latest,original))throw new Error("The link changed. Refresh and review it again.");
  const r=await createFireflyClient().DELETE("/v1/transaction-links/{id}",{params:{path:{id:original.id}}});
  if(!r.response.ok)throw new AccountApiError(r.response.status,r.error);
  const [from,to]=await Promise.all([loadJournalLinks(current.journalId),loadJournalLinks(target.journalId)]);
  if([...from,...to].some(l=>l.id===original.id))throw new Error("The link removal could not be confirmed. Refresh before retrying.");
}
