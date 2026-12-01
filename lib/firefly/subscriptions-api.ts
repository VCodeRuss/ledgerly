import { sameEditSnapshot } from "./edit-preservation";
import { requireCompletePages } from "./pagination";
import { createFireflyClient } from "./client";
import { AccountApiError } from "./accounts-api";
import { mapPage, mapSingle, mapTransaction } from "./mappers";
import { mapSubscriptionDetail, type SubscriptionDetail } from "./mappers/subscriptions";
import { subscriptionBody, subscriptionUpdateBody, subscriptionEditSnapshot, type SubscriptionForm } from "./subscriptions-model";
import type { DateRange } from "./budgets-model";
import { billQueryRange } from "./calendar-date";
import type { components } from "./generated/schema";

function checked(data: unknown, error: unknown, response: Response) {
  if (!response.ok || data === undefined) throw new AccountApiError(response.status,error);
  return data;
}
export async function loadSubscriptions(range: DateRange, signal?: AbortSignal) {
  range = billQueryRange(range);
  const client=createFireflyClient();
  return requireCompletePages(async (page, signal) => {
    const r=await client.GET("/v1/bills",{params:{query:{page,limit:50,...range}},signal});
    return mapPage(checked(r.data,r.error,r.response),mapSubscriptionDetail);
  }, { signal });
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
  if (existing) {
    const current = await loadSubscription(existing.id);
    if (!sameEditSnapshot(subscriptionEditSnapshot(existing),subscriptionEditSnapshot(current))) throw new Error("This subscription changed while editing. Close and reopen the editor before saving.");
  }
  const r=existing ? await client.PUT("/v1/bills/{id}",{params:{path:{id:existing.id}},body:subscriptionUpdateBody(form,existing) satisfies components["schemas"]["BillUpdate"]})
    : await client.POST("/v1/bills",{body:subscriptionBody(form) satisfies components["schemas"]["BillStore"]});
  if(!r.response.ok) throw new AccountApiError(r.response.status,r.error);
}
