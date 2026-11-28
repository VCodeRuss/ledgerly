// Bounded reuse of presentation-only Intl formatters; no amounts are cached.
const formatters = new Map<string, Intl.NumberFormat>();
function formatterFor(locale: string, currency: string, decimalPlaces: number): Intl.NumberFormat {
  const key = JSON.stringify([locale, currency, decimalPlaces]);
  const existing = formatters.get(key);
  if (existing) return existing;
  const formatter = new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: decimalPlaces, maximumFractionDigits: decimalPlaces });
  if (formatters.size >= 64) {
    const oldest = formatters.keys().next();
    if (!oldest.done) formatters.delete(oldest.value);
  }
  formatters.set(key, formatter);
  return formatter;
}
/** Formatting only: no accounting calculation. ECMA-402 accepts exact decimal strings. */
export function formatMoney(amount: string, currency: string, decimalPlaces: number, locale = "en-US", symbol?: string | null): string {
  if (!/^-?\d+(?:\.\d+)?$/.test(amount)) throw new TypeError("Expected a decimal string");
  if (!Number.isInteger(decimalPlaces) || decimalPlaces < 0 || decimalPlaces > 20) throw new RangeError("Invalid currency precision");
  const formatter = formatterFor(locale, currency, decimalPlaces);
  // TypeScript's Intl declarations may lag the string overload in modern browsers.
  const format = formatter.format as unknown as (value: string) => string;
  if (!symbol) return format(amount);
  const parts = formatter.formatToParts as unknown as (value: string) => Intl.NumberFormatPart[];
  return parts.call(formatter, amount).map(part => part.type === "currency" ? symbol : part.value).join("");
}
