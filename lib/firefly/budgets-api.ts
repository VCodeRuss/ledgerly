import { requireCompletePages, requireCompleteSinglePage } from "./pagination";
import { createFireflyClient } from "./client";
import { AccountApiError } from "./accounts-api";
import { mapBudget, mapBudgetLimit, mapPage, type BudgetLimit } from "./mappers";
import { budgetBody, limitBody, overlaps, type DateRange, type LimitForm } from "./budgets-model";

function checked(data: unknown, error: unknown, response: Response) {
  if (!response.ok || data === undefined) throw new AccountApiError(response.status, error);
  return data;
}
export async function loadBudgets(range: DateRange, signal?: AbortSignal) {
  const client = createFireflyClient();
  return requireCompletePages(async (page, signal) => {
    const r = await client.GET("/v1/budgets", { params: { query: { page, limit: 50, ...range } }, signal });
    return mapPage(checked(r.data, r.error, r.response), mapBudget);
  }, { signal });
}
export async function loadBudgetLimits(id: string, range: DateRange, signal?: AbortSignal): Promise<BudgetLimit[]> {
  const r = await createFireflyClient().GET("/v1/budgets/{id}/limits", { params: { path: { id }, query: range }, signal });
  // No documented paging parameters; reject a partial response instead of silently exporting it.
  return requireCompleteSinglePage(mapPage(checked(r.data, r.error, r.response), mapBudgetLimit)).filter(limit => overlaps(limit, range)).sort((a,b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}
export async function saveBudget(name: string, active: boolean, id?: string) {
  const client = createFireflyClient(), body = budgetBody(name, active);
  const r = id ? await client.PUT("/v1/budgets/{id}", { params: { path: { id } }, body }) : await client.POST("/v1/budgets", { body });
  if (!r.response.ok) throw new AccountApiError(r.response.status, r.error);
}
export async function saveBudgetLimit(id: string, form: LimitForm, existing?: BudgetLimit) {
  const client = createFireflyClient();
  const body = limitBody(form);
  // The published store schema marks budget_id read-only even though listed as required.
  // Include it consistently with the route ID; the real server uses the route binding.
  const store = { ...body, budget_id: id };
  const r = existing ? await client.PUT("/v1/budgets/{id}/limits/{limitId}", { params: { path: { id, limitId: existing.id } }, body }) : await client.POST("/v1/budgets/{id}/limits", { params: { path: { id } }, body: store });
  if (!r.response.ok) throw new AccountApiError(r.response.status, r.error);
}
