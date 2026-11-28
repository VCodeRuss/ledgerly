import { userErrorMessage } from "../ui/error-messages";
import { createFireflyClient } from "./client";
import { AccountApiError, loadAccounts, loadCurrencies, nextPage } from "./accounts-api";
import { mapPage, mapSingle, mapTransaction, mapCategory, mapTag, type Transaction } from "./mappers";
import { searchQuery, metadataBody, editableGroup, type Filters, type GroupChange } from "./transactions-model";

function checked(data: unknown, error: unknown, response: Response) {
  if (!response.ok || data === undefined) throw new AccountApiError(response.status, error);
  return data;
}
export async function loadTransactions(filters: Filters, page: number, signal?: AbortSignal) {
  const query = searchQuery(filters);
  const client = createFireflyClient();
  const r = query ? await client.GET("/v1/search/transactions", { params: { query: { query, page, limit: 50 } }, signal }) :
    await client.GET("/v1/transactions", { params: { query: { page, limit: 50, ...(filters.start ? { start: filters.start } : {}), ...(filters.end ? { end: filters.end } : {}) } }, signal });
  return mapPage(checked(r.data, r.error, r.response), mapTransaction);
}
export async function loadTransaction(id: string, signal?: AbortSignal) {
  const r = await createFireflyClient().GET("/v1/transactions/{id}", { params: { path: { id } }, signal });
  return mapSingle(checked(r.data, r.error, r.response), mapTransaction);
}
export async function loadTransactionOptions(signal?: AbortSignal) {
  const accounts = []; const categories = []; const tags = [];
  for (let page = 1; ; page++) { const r = await loadAccounts(page, signal); accounts.push(...r.items); if (!nextPage(r)) break; }
  for (let page = 1; ; page++) { const r = await createFireflyClient().GET("/v1/categories", { params: { query: { page, limit: 50 } }, signal }); const mapped = mapPage(checked(r.data, r.error, r.response), mapCategory); categories.push(...mapped.items); if (!nextPage(mapped)) break; }
  for (let page = 1; ; page++) { const r = await createFireflyClient().GET("/v1/tags", { params: { query: { page, limit: 50 } }, signal }); const mapped = mapPage(checked(r.data, r.error, r.response), mapTag); tags.push(...mapped.items); if (!nextPage(mapped)) break; }
  const currencies = await loadCurrencies(signal);
  return { accounts, categories, tags, currencies };
}
export type BulkAction = GroupChange | { kind: "delete" };
export async function changeTransaction(id: string, action: BulkAction) {
  const client = createFireflyClient();
  const current: Transaction = await loadTransaction(id);
  if (!editableGroup(current)) throw new Error("Special accounting transactions are read-only here.");
  if (action.kind === "delete") {
    const r = await client.DELETE("/v1/transactions/{id}", { params: { path: { id } } });
    if (!r.response.ok) throw new AccountApiError(r.response.status, r.error);
    return;
  }
  const r = await client.PUT("/v1/transactions/{id}", { params: { path: { id } }, body: metadataBody(current, action) });
  checked(r.data, r.error, r.response);
  const updated = await loadTransaction(id);
  const confirmed = current.splits.length === updated.splits.length && current.splits.every(s => {
    const next = updated.splits.find(j => j.journalId === s.journalId);
    if (!next) return false;
    if (action.kind === "tag") return next.tags.includes(action.tag) && s.tags.every(t => next.tags.includes(t));
    return !action.journalId || action.journalId === s.journalId ? next.category.id === action.categoryId : next.category.id === s.category.id;
  });
  if (!confirmed) throw new Error("Firefly III returned success, but the requested metadata change could not be confirmed. Inspect the transaction before retrying.");
}
// Each write is independent; failures never imply that earlier writes rolled back.
export async function runBulk(ids: string[], action: BulkAction) {
  const succeeded: string[] = []; const failed: { id: string; message: string }[] = [];
  for (const id of [...new Set(ids)]) {
    try { await changeTransaction(id, action); succeeded.push(id); }
    catch (e) { failed.push({id, message: userErrorMessage(e,"write")}); }
  }
  return { succeeded, failed };
}
