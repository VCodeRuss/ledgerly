// Legacy filename retained for incremental updates. Native currency reporting only.
import { createFireflyClient } from "./client";
import { loadSummary } from "./dashboard-api";
import { mapPage, record } from "./mappers/read";
import type { DateRange } from "./budgets-model";
import { shiftDay, snapshotDays, summaryEntry } from "./dashboard-model";
import { evaluateWorth, mapDatedBalance, nativeSummaryRows, type DatedBalance, type WorthSnapshot } from "./combined-net-worth-model";

async function conversionPreference(signal?:AbortSignal):Promise<boolean|null> {
  const r=await createFireflyClient().GET("/v1/preferences/{name}",{params:{path:{name:"convert_to_primary"}},signal});
  // v6.7.8 uses false when the preference has not been set.
  if(r.response.status===404)return false;
  if(!r.response.ok)return null;
  const a=record(record(record(r.data).data).attributes);
  return a.name==="convert_to_primary"&&typeof a.data==="boolean"?a.data:null;
}
async function datedAccounts(date:string,signal?:AbortSignal):Promise<DatedBalance[]> {
  const client=createFireflyClient(), all:DatedBalance[]=[];
  for(let page=1;page<=100;page++){
    const r=await client.GET("/v1/accounts",{params:{query:{page,limit:50,type:"all",date}},signal});
    if(!r.response.ok)throw new Error("Dated accounts unavailable");
    const p=mapPage(r.data,mapDatedBalance);
    if(p.pagination.currentPage!==page||p.items.length!==p.pagination.count)throw new Error("Inconsistent account pagination");
    all.push(...p.items);
    if(page>=p.pagination.totalPages){if(all.length!==p.pagination.total)throw new Error("Incomplete account list");return all;}
  }
  throw new Error("Account pagination limit exceeded");
}
export async function loadWorthSnapshot(range:DateRange,signal?:AbortSignal):Promise<WorthSnapshot> {
  const preference=await conversionPreference(signal).catch(()=>null);
  if(signal?.aborted)throw new Error("Snapshot request cancelled");
  if(preference===false)return evaluateWorth(await loadSummary(range,signal),null,preference,range.end);
  // Only use dated native account balances as an explicitly labeled fallback.
  // Do not request exchange rates or use converted summary fields.
  const accounts=await datedAccounts(range.end,signal).catch(()=>null);
  if(signal?.aborted)throw new Error("Snapshot request cancelled");
  return evaluateWorth([],accounts,preference,range.end);
}
export async function loadNativeWorthAt(range:DateRange,code:string,signal?:AbortSignal):Promise<string|null> {
  const preference=await conversionPreference(signal).catch(()=>null);
  if(signal?.aborted)throw new Error("Snapshot request cancelled");
  if(preference!==false)return null;
  return summaryEntry(nativeSummaryRows(await loadSummary(range,signal),preference),code,"net-worth")?.value??null;
}
export async function loadWorthHistory(range:DateRange,code:string,last:string|null,signal?:AbortSignal){
  const results:{date:string;value:string|null}[]=[];
  for(const date of snapshotDays(range)){
    if(date===range.end){results.push({date,value:last});continue;}
    try{results.push({date,value:await loadNativeWorthAt({start:shiftDay(date,-1),end:date},code,signal)});}catch{if(signal?.aborted)throw new Error("Snapshot request cancelled");results.push({date,value:null});}
  }
  return results;
}
