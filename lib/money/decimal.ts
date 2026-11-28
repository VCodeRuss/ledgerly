import Decimal from "decimal.js";

import { decimalString, type DecimalString } from "./value";
export { decimalString, nullableDecimal, type DecimalString } from "./value";

// Precision derived from string lengths (metadata, not financial arithmetic).
// This avoids decimal.js's default 20-significant-digit rounding for sums.
function exactPair(left: string, right: string) {
  const a = decimalString(left);
  const b = decimalString(right);
  const Exact = Decimal.clone({ precision: a.length + b.length + 2 });
  return [new Exact(a), new Exact(b)] as const;
}

export function addDecimal(left: string, right: string): DecimalString {
  const [a, b] = exactPair(left, right);
  return decimalString(a.plus(b).toFixed());
}
export function subtractDecimal(left: string, right: string): DecimalString {
  const [a, b] = exactPair(left, right);
  return decimalString(a.minus(b).toFixed());
}
export function compareDecimal(left: string, right: string): -1 | 0 | 1 {
  const [a, b] = exactPair(left, right);
  const result = a.comparedTo(b);
  return result < 0 ? -1 : result > 0 ? 1 : 0;
}
export function negateDecimal(value: string): DecimalString {
  return decimalString(new Decimal(decimalString(value)).negated().toFixed());
}
export function absoluteDecimal(value: string): DecimalString {
  return decimalString(new Decimal(decimalString(value)).abs().toFixed());
}
/** Round only at an explicit presentation boundary. */
export function roundDecimal(value: string, places: number): DecimalString {
  if (!Number.isInteger(places) || places < 0 || places > 20) throw new RangeError("Invalid decimal places");
  return decimalString(new Decimal(decimalString(value)).toFixed(places, Decimal.ROUND_HALF_UP));
}

export type Money = Readonly<{ amount: DecimalString; currencyCode: string }>;
export function money(amount: unknown, currencyCode: string): Money {
  if (!/^[A-Z]{3}$/.test(currencyCode)) throw new TypeError("Expected a three-letter currency code");
  return { amount: decimalString(amount), currencyCode };
}
/** UI-only sums of already reported values; never a replacement for server balances. */
export function sumMoney(currencyCode: string, entries: readonly Money[]): Money {
  return entries.reduce((total, entry) => {
    if (entry.currencyCode !== currencyCode) throw new RangeError("Cannot sum different currencies");
    return money(addDecimal(total.amount, entry.amount), currencyCode);
  }, money("0", currencyCode));
}
