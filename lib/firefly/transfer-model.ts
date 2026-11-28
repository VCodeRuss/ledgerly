import type { Account, TransactionSplit } from "./mappers";

/** Validate a user-entered decimal without rounding meaningful digits. */
export function transferAmountError(value: string, places: number | null): string | null {
  if (!/^\d+(?:\.\d+)?$/.test(value) || !/[1-9]/.test(value)) return "Enter a positive decimal amount without commas.";
  if (places === null || !Number.isInteger(places) || places < 0 || places > 12) return "Currency precision is unavailable. Refresh the account or use Firefly III.";
  const fraction = (value.split(".")[1] ?? "").replace(/0+$/, "");
  return fraction.length > places ? `Use at most ${places} meaningful decimal places.` : null;
}

/** The API's normal amount is the source amount; foreign_amount is the destination amount for an FX transfer. */
export function transferLegs(split: TransactionSplit) {
  const sent = { value: split.amount, currency: split.currency };
  const received = split.foreignCurrency.code && split.foreignCurrency.code !== split.currency.code
    ? { value: split.foreignAmount, currency: split.foreignCurrency }
    : split.foreignAmount !== null || split.foreignCurrency.code
      ? { value: null, currency: split.foreignCurrency }
      : sent;
  return { sent, received, hasForeign: split.foreignAmount !== null || !!split.foreignCurrency.code };
}

/** Never show a different currency as the native movement of an asset account. */
export function transferAccountLeg(split: TransactionSplit, outgoing: boolean, native?: Account["currency"]) {
  const {sent, received} = transferLegs(split);
  const leg = outgoing ? sent : received;
  if (native && (!native.code || native.code !== leg.currency.code)) return { value: null, currency: native };
  return leg;
}
