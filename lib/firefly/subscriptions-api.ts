import { createFireflyClient } from "./client";
import { AccountApiError, nextPage } from "./accounts-api";
import { mapPage, mapSingle, mapTransaction } from "./mappers";
import { mapSubscriptionDetail, type SubscriptionDetail } from "./mappers/subscriptions";
import { subscriptionBody, subscriptionUpdateBody, type SubscriptionForm } from "./subscriptions-model";
import type { DateRange } from "./budgets-model";
import type { components } from "./generated/schema";

function checked(data: unknown, error: unknown, response: Response) {
  if (!response.ok || data === undefined) throw new AccountApiError(response.status,error);
  return data;
}
export async function loadSubscriptions(range: DateRange, signal?: AbortSignal) {
  const client=createFireflyClient(), rows:SubscriptionDetail[]=[];
  for(let page=1;;page++) {
    const r=await client.GET("/v1/bills",{params:{query:{page,limit:50,...range}},signal});
    const result=mapPage(checked(r.data,r.error,r.response),mapSubscriptionDetail);
    rows.push(...result.items);
    if (!nextPage(result)) return rows;
  }
}
export async function loadSubscription(id:string, signal?:AbortSignal) {
  const r=await createFireflyClient().GET("/v1/bills/{id}",{params:{path:{id}},signal});
  return mapSingle(checked(r.data,r.error,r.response),mapSubscriptionDetail);
}
export async function loadSubscriptionTransactions(id: string,page: number,signal?:AbortSignal) {
  const r=await createFireflyClient().GET("/v1/bills/{id}/transactions",{params:{path:{id},query:{page,limit:50}},signal});
  return mapPage(checked(r.data,r.error,r.response),mapTransaction);
}
export async function saveSubscription(form: SubscriptionForm, existing?:SubscriptionDetail) {
  const client=createFireflyClient();
  const r=existing ? await client.PUT("/v1/bills/{id}",{params:{path:{id:existing.id}},body:subscriptionUpdateBody(form,existing) satisfies components["schemas"]["BillUpdate"]})
    : await client.POST("/v1/bills",{body:subscriptionBody(form) satisfies components["schemas"]["BillStore"]});
  if(!r.response.ok) throw new AccountApiError(r.response.status,r.error);
}
