import { createFireflyClient } from "./client";
import { loadGoals } from "./goals-api";
import { AccountApiError, nextPage } from "./accounts-api";
import { mapCurrency, mapPage, type Currency } from "./mappers";
import { currencyState, validateCurrencyChange, currencyChangeApplied, definitionBody, validateDefinitionDeletion, type CurrencyDefinitionChange, type CurrencyChange } from "./currency-management-model";

export async function loadCurrencySettings(signal?: AbortSignal): Promise<Currency[]> {
  const client = createFireflyClient();
  const all: Currency[] = [];
  for (let page = 1; ; page++) {
    const r = await client.GET("/v1/currencies", { params: { query: { page, limit: 50 } }, signal });
    if (!r.response.ok || r.data === undefined) throw new AccountApiError(r.response.status, r.error);
    const mapped = mapPage(r.data, mapCurrency);
    all.push(...mapped.items);
    if (!nextPage(mapped)) break;
    if (mapped.pagination.currentPage !== page || page >= 100) throw new Error("Currency pagination is inconsistent.");
  }
  currencyState(all);
  return all.sort((a, b) => a.code.localeCompare(b.code));
}

export async function saveCurrencyChange(change: CurrencyChange): Promise<Currency[]> {
  // Refresh before writing. Firefly owns in-use validation; do not modify accounts to force a disable.
  const before = await loadCurrencySettings();
  validateCurrencyChange(before, change);
  if (currencyChangeApplied(before, change)) return before;
  const client = createFireflyClient();
  const options = { params: { path: { code: change.code } } };
  // Actual v6.7.8 controllers return JSON 200; OpenAPI advertises 204. Accept either successful status.
  const r = change.action === "enable" ? await client.POST("/v1/currencies/{code}/enable", options)
    : change.action === "disable" ? await client.POST("/v1/currencies/{code}/disable", options)
    : await client.POST("/v1/currencies/{code}/primary", options);
  if (r.response.status === 409 && change.action === "disable") throw new Error("Firefly III refused to disable this currency. It may still be used by accounts, transactions, budgets or other records. Leave it enabled.");
  if (!r.response.ok) throw new AccountApiError(r.response.status, r.error);
  const after = await loadCurrencySettings();
  if (!currencyChangeApplied(after, change)) throw new Error("The server did not confirm the requested currency setting. Refresh and check before retrying.");
  return after;
}


export async function saveCurrencyDefinition(change: CurrencyDefinitionChange): Promise<Currency[]> {
  const before = await loadCurrencySettings();
  const previousPrimary = currencyState(before).primary.id;
  const client = createFireflyClient();
  if (change.action === "delete") {
    const target = validateDefinitionDeletion(before, change);
    // The backend owns global in-use checks. Also check goals visible to this administration,
    // because the v6.7.8 currency repository does not explicitly check them.
    for (let page = 1; ; page++) {
      const goals = await loadGoals(page);
      if (goals.items.some(goal => !goal.currency.code || goal.currency.code === target.code)) throw new Error("A savings goal uses this currency or its currency could not be verified. Deletion blocked.");
      if (!nextPage(goals)) break;
      if (goals.pagination.currentPage !== page || page >= 100) throw new Error("Could not verify savings goal usage.");
    }
    validateDefinitionDeletion(await loadCurrencySettings(), change);
    const r = await client.DELETE("/v1/currencies/{code}", { params: { path: { code: target.code } } });
    if (!r.response.ok) throw new AccountApiError(r.response.status, r.error);
    const after = await loadCurrencySettings();
    if (after.some(c => c.id === target.id || c.code === target.code) || currencyState(after).primary.id !== previousPrimary) throw new Error("Deletion could not be confirmed. Refresh before retrying.");
    return after;
  }
  const body = definitionBody(before, change);
  if (change.action === "create") {
    if (body.code === undefined || body.decimal_places === undefined) throw new Error("Incomplete currency definition.");
    const r = await client.POST("/v1/currencies", { body: { code: body.code, name: body.name, symbol: body.symbol, decimal_places: body.decimal_places, enabled: true } });
    if (!r.response.ok) throw new AccountApiError(r.response.status, r.error);
    const after = await loadCurrencySettings();
    if (!after.some(c => c.code === body.code && c.name === body.name && c.symbol === body.symbol && c.decimalPlaces === body.decimal_places && c.enabled === true && c.primary === false) || currencyState(after).primary.id !== previousPrimary) throw new Error("Currency creation could not be confirmed. Refresh before retrying; do not create duplicates.");
    return after;
  }
  // Only submit metadata. Never send enabled/default/code/precision on an edit.
  const r = await client.PUT("/v1/currencies/{code}", { params: { path: { code: change.original.code } }, body: { name: body.name, symbol: body.symbol } });
  if (!r.response.ok) throw new AccountApiError(r.response.status, r.error);
  const after = await loadCurrencySettings();
  if (!after.some(c => c.id === change.original.id && c.code === change.original.code && c.name === body.name && c.symbol === body.symbol && c.decimalPlaces === change.original.decimalPlaces && c.enabled === change.original.enabled && c.primary === change.original.primary) || currencyState(after).primary.id !== previousPrimary) throw new Error("Currency edit was not confirmed. Firefly III may require owner permissions. Refresh before retrying.");
  return after;
}
