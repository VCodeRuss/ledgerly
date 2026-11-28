import { createFireflyClient } from "./client";
import { AccountApiError } from "./accounts-api";
import { mapBudget, mapBudgetLimit, mapSingle } from "./mappers";
import { mapSubscriptionDetail } from "./mappers/subscriptions";
import { loadRecurrence } from "./recurrences-api";
import { requireUnchangedDeletion, type DeleteTarget } from "./everyday-delete-model";

function checked(data:unknown,error:unknown,response:Response) {
  if(!response.ok||data===undefined) throw new AccountApiError(response.status,error);
  return data;
}
function deleted(response:Response,error:unknown) {
  if(!response.ok) throw new AccountApiError(response.status,error);
  if(response.status!==204) throw new Error("Unexpected deletion response. Refresh and check whether the record still exists before retrying.");
}
export async function deleteEverydayRecord(target:DeleteTarget) {
  const client=createFireflyClient(),id=target.record.id;
  switch(target.kind) {
    case "budget": {
      const read=await client.GET("/v1/budgets/{id}",{params:{path:{id}}});
      requireUnchangedDeletion(target,{kind:"budget",record:mapSingle(checked(read.data,read.error,read.response),mapBudget)});
      const r=await client.DELETE("/v1/budgets/{id}",{params:{path:{id}}});deleted(r.response,r.error);break;
    }
    case "limit": {
      const parent=target.budget.id,limitId=id;
      if(target.record.budgetId!==parent) throw new Error("This limit does not belong to the selected budget.");
      // GET declares limitId as an integer; DELETE declares it as a string.
      const numericLimitId=Number(limitId);
      if(!Number.isSafeInteger(numericLimitId)||numericLimitId<1||String(numericLimitId)!==limitId) throw new Error("Invalid budget limit ID.");
      const read=await client.GET("/v1/budgets/{id}",{params:{path:{id:parent}}});
      const budget=mapSingle(checked(read.data,read.error,read.response),mapBudget);
      const path={id:parent,limitId};
      const limit=await client.GET("/v1/budgets/{id}/limits/{limitId}",{params:{path:{id:parent,limitId:numericLimitId}}});
      requireUnchangedDeletion(target,{kind:"limit",budget,record:mapSingle(checked(limit.data,limit.error,limit.response),mapBudgetLimit)});
      const r=await client.DELETE("/v1/budgets/{id}/limits/{limitId}",{params:{path}});deleted(r.response,r.error);break;
    }
    case "subscription": {
      const read=await client.GET("/v1/bills/{id}",{params:{path:{id}}});
      requireUnchangedDeletion(target,{kind:"subscription",record:mapSingle(checked(read.data,read.error,read.response),mapSubscriptionDetail)});
      const r=await client.DELETE("/v1/bills/{id}",{params:{path:{id}}});deleted(r.response,r.error);break;
    }
    case "recurrence": {
      requireUnchangedDeletion(target,{kind:"recurrence",record:await loadRecurrence(id)});
      const r=await client.DELETE("/v1/recurrences/{id}",{params:{path:{id}}});deleted(r.response,r.error);break;
    }
  }
}
