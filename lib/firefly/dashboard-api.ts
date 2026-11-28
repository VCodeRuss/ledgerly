import { createFireflyClient } from "./client";
import { AccountApiError, nextPage } from "./accounts-api";
import { loadBudgets, loadBudgetLimits } from "./budgets-api";
import type { DateRange } from "./budgets-model";
import { mapSummary, mapCategoryInsight } from "./mappers/dashboard";
import { mapPage, mapSubscription, mapSavingsGoal, mapTransaction, type Subscription, type SavingsGoal } from "./mappers";
import { shiftDay, snapshotDays, summaryEntry } from "./dashboard-model";
function checked(data: unknown, error: unknown, response: Response) {
  if (!response.ok || data === undefined) throw new AccountApiError(response.status,error);
  return data;
}
export async function loadSummary(range: DateRange, signal?: AbortSignal) {
  const r = await createFireflyClient().GET("/v1/summary/basic", {params:{query:range},signal});
  return mapSummary(checked(r.data,r.error,r.response));
}
export async function loadNetWorthHistory(range: DateRange, code: string, last: string | null, signal?: AbortSignal) {
  const results: {date:string;value:string|null}[]=[];
  // The hero already represents the final snapshot. Do not duplicate that request.
  for (const date of snapshotDays(range)) {
    if (date===range.end) {results.push({date,value:last});continue;}
    const rows=await loadSummary({start:shiftDay(date,-1),end:date},signal);
    results.push({date,value:summaryEntry(rows,code,"net-worth")?.value??null});
  }
  return results;
}
export async function loadCategoryInsight(range: DateRange, signal?: AbortSignal) {
  const client=createFireflyClient();
  const [a,b]=await Promise.all([client.GET("/v1/insight/expense/category",{params:{query:range},signal}),client.GET("/v1/insight/expense/no-category",{params:{query:range},signal})]);
  return [...mapCategoryInsight(checked(a.data,a.error,a.response)),...mapCategoryInsight(checked(b.data,b.error,b.response),true)];
}
export async function loadDashboardBudgets(range: DateRange, signal?: AbortSignal) {
  const budgets=(await loadBudgets(range,signal)).filter(b=>b.active!==false);
  // Dashboard preview only: cap the number of extra limit requests.
  return {total:budgets.length, items:await Promise.all(budgets.slice(0,4).map(async budget=>({budget,limits:await loadBudgetLimits(budget.id,range,signal)})))};
}
export async function loadDashboardBills(range: DateRange, signal?: AbortSignal) {
  const client=createFireflyClient(), rows:Subscription[]=[];
  for(let page=1;;page++){
    const r=await client.GET("/v1/bills",{params:{query:{page,limit:50,...range}},signal});
    const result=mapPage(checked(r.data,r.error,r.response),mapSubscription);rows.push(...result.items);
    if(!nextPage(result))return rows;
  }
}
export async function loadDashboardGoals(signal?: AbortSignal) {
  const client=createFireflyClient(),rows:SavingsGoal[]=[];
  for(let page=1;;page++){
    const r=await client.GET("/v1/piggy-banks",{params:{query:{page,limit:50}},signal});
    const result=mapPage(checked(r.data,r.error,r.response),mapSavingsGoal);rows.push(...result.items);
    if(!nextPage(result))return rows;
  }
}
export async function loadRecent(range: DateRange,signal?:AbortSignal) {
  const r=await createFireflyClient().GET("/v1/transactions",{params:{query:{page:1,limit:10,...range}},signal});
  return mapPage(checked(r.data,r.error,r.response),mapTransaction).items;
}
