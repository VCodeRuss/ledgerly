import { createFireflyClient } from "./client";
import { AccountApiError, loadAccount, loadAccounts, nextPage } from "./accounts-api";
import { accountOrderOptions, canOrderAccount, updateAccountBody } from "./accounts-model";
import type { Account } from "./mappers";
import type { components } from "./generated/schema";

export async function loadOrderOptions(account: Account, signal?: AbortSignal) {
  const items: Account[] = [];
  for (let page = 1; ; page++) {
    const result = await loadAccounts(page, signal, undefined, true);
    items.push(...result.items);
    if (!nextPage(result)) break;
  }
  return accountOrderOptions(account, items);
}

export async function saveAccountOrder(account: Account, order: number) {
  if (!canOrderAccount(account) || !Number.isSafeInteger(order) || order < 0 || order === account.order) throw new AccountApiError(422, {});
  // Never write to sibling IDs. Firefly owns renumbering and may normalize the value.
  const fresh = await loadAccount(account.id);
  if (fresh.id !== account.id || !canOrderAccount(fresh) || fresh.type !== account.type || fresh.order !== account.order || fresh.liabilityType !== account.liabilityType) throw new AccountApiError(409, {});
  const options = await loadOrderOptions(fresh);
  if (!options.some(option => option.value === order) || !options.some(option => option.value === fresh.order)) throw new AccountApiError(409, {});
  const body: components["schemas"]["AccountUpdate"] = { ...updateAccountBody(fresh, {}), order };
  const { response, error } = await createFireflyClient().PUT("/v1/accounts/{id}", { params: { path: { id: fresh.id } }, body });
  if (!response.ok) throw new AccountApiError(response.status, error);
  const saved = await loadAccount(fresh.id);
  if (saved.id !== fresh.id || saved.active !== true || saved.type !== fresh.type || saved.order === null) throw new Error("Account order could not be confirmed.");
  return saved;
}
