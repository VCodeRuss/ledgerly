import type { Currency } from "./mappers";

export type CurrencyAction = "enable" | "disable" | "primary";
export type CurrencyChange = { code: string; action: CurrencyAction };

// Three-letter codes keep compatibility with current Ledgerly financial forms.
export function isManagedCurrencyCode(code: string): boolean {
  return /^[A-Z]{3}$/.test(code);
}
export function currencyActionRoute(path: string[]): boolean {
  return path.length === 3 && path[0] === "currencies" && isManagedCurrencyCode(path[1]) &&
    (path[2] === "enable" || path[2] === "disable" || path[2] === "primary");
}
export function currencyState(currencies: readonly Currency[]) {
  const primary = currencies.filter(c => c.primary === true);
  if (primary.length !== 1 || primary[0].enabled !== true || new Set(currencies.map(c => c.code)).size !== currencies.length ||
      currencies.some(c => c.enabled === null || c.primary === null)) {
    throw new Error("Firefly III returned incomplete or inconsistent currency settings. Refresh before changing currencies.");
  }
  return { primary: primary[0], enabled: currencies.filter(c => c.enabled === true) };
}
export function validateCurrencyChange(currencies: readonly Currency[], change: CurrencyChange) {
  const { primary, enabled } = currencyState(currencies);
  const target = currencies.find(c => c.code === change.code);
  if (!target || !isManagedCurrencyCode(change.code)) throw new Error("Select a supported currency from the server list.");
  if (change.action === "disable" && (target.code === primary.code || enabled.length <= 1)) {
    throw new Error("The primary or last enabled currency cannot be disabled.");
  }
  if (change.action === "primary" && target.enabled !== true) throw new Error("Enable the currency first.");
  return target;
}
export function currencyChangeApplied(currencies: readonly Currency[], change: CurrencyChange): boolean {
  const { primary } = currencyState(currencies);
  const target = currencies.find(c => c.code === change.code);
  if (!target) return false;
  if (change.action === "primary") return primary.code === target.code && target.enabled === true;
  return target.enabled === (change.action === "enable");
}

export type CurrencyDefinition = { code: string; name: string; symbol: string; decimalPlaces: string };
export type CurrencyDefinitionChange =
  | { action: "create"; draft: CurrencyDefinition }
  | { action: "edit"; original: Currency; draft: CurrencyDefinition }
  | { action: "delete"; original: Currency; confirmation: string };

export function definitionDraft(currency?: Currency): CurrencyDefinition {
  return currency ? { code: currency.code, name: currency.name, symbol: currency.symbol, decimalPlaces: currency.decimalPlaces === null ? "" : String(currency.decimalPlaces) }
    : { code: "", name: "", symbol: "", decimalPlaces: "2" };
}

export function definitionBody(currencies: readonly Currency[], change: Extract<CurrencyDefinitionChange, { action: "create" | "edit" }>) {
  currencyState(currencies);
  const { draft } = change;
  const code = draft.code.trim().toUpperCase(), name = draft.name.trim(), symbol = draft.symbol.trim();
  if (!isManagedCurrencyCode(code)) throw new Error("Use a three-letter currency code (A–Z).");
  if (!name || name.length > 255 || /[<>\u0000-\u001f\u007f]/.test(name)) throw new Error("Enter a valid currency name (1–255 characters).");
  if (!symbol || symbol.length > 32 || /[<>\u0000-\u001f\u007f]/.test(symbol)) throw new Error("Enter a valid currency symbol (1–32 characters).");
  // Firefly III v6.7.8 HTML-escapes definitions before storage; avoid ambiguous round trips.
  if (/[&"']/.test(name + symbol)) throw new Error("Use a name and symbol without ampersands or quotation marks in this version.");
  const existing = change.action === "edit" ? assertDefinitionUnchanged(currencies, change.original) : undefined;
  if (existing && (code !== existing.code || draft.decimalPlaces !== definitionDraft(existing).decimalPlaces)) throw new Error("Currency code and precision cannot be changed here.");
  if (currencies.some(c => c.id !== existing?.id && (c.code.toUpperCase() === code || c.name.toLowerCase() === name.toLowerCase() || c.symbol === symbol))) throw new Error("That currency code, name or symbol is already in use.");
  if (change.action === "edit") return { name, symbol };
  if (!/^(?:[0-9]|1[0-2])$/.test(draft.decimalPlaces)) throw new Error("Choose a precision from 0 to 12 decimal places.");
  return { code, name, symbol, decimal_places: Number(draft.decimalPlaces), enabled: true };
}

export function assertDefinitionUnchanged(currencies: readonly Currency[], original: Currency): Currency {
  const found = currencies.find(c => c.id === original.id && c.code === original.code);
  if (!found || !isManagedCurrencyCode(found.code) || found.name !== original.name || found.symbol !== original.symbol || found.decimalPlaces !== original.decimalPlaces || found.enabled !== original.enabled || found.primary !== original.primary) throw new Error("This currency changed. Refresh and reopen its editor.");
  return found;
}

// No API property identifies built-in versus custom definitions. Protect recognized currencies as an additional precaution.
export function canDeleteDefinition(currency: Currency): boolean {
  if (!isManagedCurrencyCode(currency.code) || currency.enabled !== false || currency.primary !== false) return false;
  try { return !Intl.supportedValuesOf("currency").includes(currency.code) && !["USD", "PHP", "EUR"].includes(currency.code); }
  catch { return false; }
}
export function validateDefinitionDeletion(currencies: readonly Currency[], change: Extract<CurrencyDefinitionChange, { action: "delete" }>) {
  currencyState(currencies);
  const found = assertDefinitionUnchanged(currencies, change.original);
  if (!canDeleteDefinition(found)) throw new Error("Only disabled, non-primary custom currency candidates can be deleted here.");
  if (change.confirmation !== found.code) throw new Error("Type the exact currency code to confirm deletion.");
  return found;
}
