import { decimalString, type DecimalString } from "../../money/value";
import { array, record, text, optionalInteger, optionalText } from "./read";

export type SummaryMetric = "net-worth" | "earned" | "spent" | "balance";
export type SummaryEntry = { metric: SummaryMetric; currency: { code: string; symbol: string | null; decimalPlaces: number | null }; value: DecimalString | null; formatted: string | null };
const metrics: SummaryMetric[] = ["net-worth", "earned", "spent", "balance"];
/** v6.7.8 server emits decimal strings, even though OpenAPI describes a double.
 * Never convert a parsed JSON number into a monetary string; use the server-formatted fallback. */
export function mapSummary(raw: unknown): SummaryEntry[] {
  if (Array.isArray(raw) && raw.length === 0) return [];
  return Object.entries(record(raw, "basic summary")).flatMap(([key, item]) => {
    const metric = metrics.find(m => key.startsWith(`${m}-in-`));
    if (!metric) return [];
    const a = record(item);
    const code = text(a.currency_code, "summary currency");
    if (key !== `${metric}-in-${code}`) throw new TypeError("Inconsistent summary currency");
    return [{ metric, currency: { code, symbol: optionalText(a.currency_symbol), decimalPlaces: optionalInteger(a.currency_decimal_places) }, value: typeof a.monetary_value === "string" ? decimalString(a.monetary_value) : null, formatted: optionalText(a.value_parsed) }];
  });
}
export function mapCategoryInsight(raw: unknown, uncategorized = false) {
  return array(raw).map(item => {
    const a = record(item);
    const code = text(a.currency_code, "insight currency");
    return { id: uncategorized ? "uncategorized" : text(a.id), name: uncategorized ? "Uncategorized" : text(a.name), code, value: decimalString(a.difference) };
  });
}
export type CategoryInsight = ReturnType<typeof mapCategoryInsight>[number];
