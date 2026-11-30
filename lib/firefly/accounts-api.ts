import { createFireflyClient } from "./client";
import type { components } from "./generated/schema";
import { mapAccount, mapCurrency, mapPage, mapSingle, mapTransaction, type Account } from "./mappers";
import { accountActivityQueryPeriod, accountGroup, datedBalance, type AccountForm, createAccountBody, updateAccountBody, type HistoryPoint } from "./accounts-model";
import type { Page } from "./mappers/read";

export class AccountApiError extends Error {
  constructor(public readonly status: number, body: unknown) {
    const obj = body && typeof body === "object" ? body as Record<string, unknown> : {};
    super(typeof obj.message === "string" ? obj.message : `Firefly III request failed (${status}).`);
    this.fields = {};
    if (obj.errors && typeof obj.errors === "object") for (const [key, val] of Object.entries(obj.errors)) {
      if (Array.isArray(val)) this.fields[key] = val.filter((s): s is string => typeof s === "string").join(" ");
      else if (typeof val === "string") this.fields[key] = val;
    }
  }
  readonly fields: Record<string, string>;
}
function result(data: unknown, error: unknown, response: Response) {
  if (!response.ok || data === undefined) throw new AccountApiError(response.status, error);
  return data;
}
export function nextPage<T>(last: Page<T>) { return last.pagination.currentPage < last.pagination.totalPages ? last.pagination.currentPage + 1 : undefined; }
export async function loadAccounts(page: number, signal?: AbortSignal, date?: string, active?: boolean) {
  const { data, error, response } = await createFireflyClient().GET("/v1/accounts", { params: { query: { page, limit: 50, type: "all", ...(date ? { date } : {}), ...(active === undefined ? {} : { active }) } }, signal });
  return mapPage(result(data, error, response), mapAccount);
}
export async function loadAccount(id: string, signal?: AbortSignal) {
  const { data, error, response } = await createFireflyClient().GET("/v1/accounts/{id}", { params: { path: { id } }, signal });
  return mapSingle(result(data, error, response), mapAccount);
}
export async function loadDatedBalance(account: Account, date: string, signal?: AbortSignal) {
  const { data, error, response } = await createFireflyClient().GET("/v1/accounts/{id}", { params: { path: { id: account.id }, query: { date } }, signal });
  return datedBalance(account, mapSingle(result(data, error, response), mapAccount), date);
}
export async function searchAccounts(name: string, page: number, signal?: AbortSignal) {
  const { data, error, response } = await createFireflyClient().GET("/v1/search/accounts", { params: { query: { query: name, field: "name", type: "all", page, limit: 50 } }, signal });
  return mapPage(result(data, error, response), mapAccount);
}
export async function loadActivity(id: string, page: number, signal?: AbortSignal, period?: { start: string; end: string }) {
  const { data, error, response } = await createFireflyClient().GET("/v1/accounts/{id}/transactions", { params: { path: { id }, query: { page, limit: 50, ...(accountActivityQueryPeriod(period) ?? {}) } }, signal });
  return mapPage(result(data, error, response), mapTransaction);
}
export async function loadCurrencies(signal?: AbortSignal) {
  const all = [];
  for (let page = 1; ; page++) {
    const { data, error, response } = await createFireflyClient().GET("/v1/currencies", { params: { query: { page, limit: 50 } }, signal });
    const mapped = mapPage(result(data, error, response), mapCurrency);
    all.push(...mapped.items);
    if (!nextPage(mapped)) break;
  }
  return all.filter(c => c.enabled === true);
}
export async function loadHistory(account: Account, days: string[], signal?: AbortSignal): Promise<HistoryPoint[]> {
  // Fetch dated snapshots serially; never reconstruct a balance from transactions.
  const out: HistoryPoint[] = [];
  for (const date of days) {
    for (let page = 1; ; page++) {
      const mapped = await loadAccounts(page, signal, date);
      const match = mapped.items.find(a => a.id === account.id && accountGroup(a.type) === accountGroup(account.type));
      if (match) { if (match.currentBalance !== null && match.currency.code === account.currency.code) out.push({ date, value: match.currentBalance }); break; }
      if (!nextPage(mapped)) break;
    }
  }
  return out;
}
export async function createAccount(form: AccountForm) {
  const body: components["schemas"]["AccountStore"] = createAccountBody(form);
  const { data, error, response } = await createFireflyClient().POST("/v1/accounts", { body });
  return mapSingle(result(data, error, response), mapAccount);
}
export async function updateAccount(account: Account, changes: Parameters<typeof updateAccountBody>[1]) {
  const body: components["schemas"]["AccountUpdate"] = updateAccountBody(account, changes);
  const { data, error, response } = await createFireflyClient().PUT("/v1/accounts/{id}", { params: { path: { id: account.id } }, body });
  return mapSingle(result(data, error, response), mapAccount);
}
