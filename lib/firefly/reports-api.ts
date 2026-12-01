import { createFireflyClient } from "./client";
import { AccountApiError } from "./accounts-api";
import { loadBudgets, loadBudgetLimits } from "./budgets-api";
import { loadCategoryInsight } from "./dashboard-api";
import { loadNativeWorthAt } from "./combined-net-worth-api";
import { snapshotDays } from "./dashboard-model";
import { closingBalanceRange, exactReportRange } from "./calendar-date";
import { array, record, text } from "./mappers/read";
import { decimalString } from "../money/value";
import type { DateRange } from "./budgets-model";
import { categoryReport, cashflowReport, netWorthReport, budgetReport, type ReportKind, type ReportData } from "./reports-model";

export function mapTotals(raw:unknown) {
  return array(raw).map(item=>{const row=record(item);return {code:text(row.currency_code),value:decimalString(row.difference)};});
}
function checked(data:unknown,error:unknown,response:Response) {
  if(!response.ok||data===undefined) throw new AccountApiError(response.status,error);
  return data;
}
export async function loadReport(kind:ReportKind,range:DateRange,code:string,today:string,signal?:AbortSignal):Promise<ReportData> {
  range = exactReportRange(range,today);
  switch(kind) {
    case "categories":return categoryReport(await loadCategoryInsight(range,signal),code);
    case "cashflow": {
      const client=createFireflyClient();
      const [a,b]=await Promise.all([client.GET("/v1/insight/income/total",{params:{query:range},signal}),client.GET("/v1/insight/expense/total",{params:{query:range},signal})]);
      return cashflowReport(mapTotals(checked(a.data,a.error,a.response)),mapTotals(checked(b.data,b.error,b.response)),code);
    }
    case "networth": {
      const rows=[];
      for(const date of snapshotDays(range)) {
        try {rows.push({date,value:await loadNativeWorthAt(closingBalanceRange(date),code,signal)});}catch{if(signal?.aborted)throw new Error("Report request cancelled");rows.push({date,value:null});}
      }
      const report=netWorthReport(rows);
      return {...report,rows:report.rows.map(r=>({...r,detail:r.values[0]===null?"Native snapshot unavailable.":"Native net worth"}))};
    }
    case "budgets": {
      // Include historical/inactive budgets as well; no dashboard preview cap.
      const budgets=await loadBudgets(range,signal), groups=[];
      for(const budget of budgets) groups.push({budget,limits:await loadBudgetLimits(budget.id,range,signal)});
      return budgetReport(groups,code,today);
    }
  }
}
