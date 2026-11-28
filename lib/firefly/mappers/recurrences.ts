import { array, optionalBool, optionalInteger, optionalText, record, text } from "./read";
import { decimalString } from "../../money/value";

export function mapRecurrence(raw: unknown) {
  const root = record(raw);
  if (root.type !== "recurrences") throw new TypeError("Expected recurrences resource");
  const a = record(root.attributes);
  return {
    id: text(root.id), title: text(a.title), type: text(a.type), description: optionalText(a.description),
    firstDate: text(a.first_date), latestDate: optionalText(a.latest_date), repeatUntil: optionalText(a.repeat_until),
    count: optionalInteger(a.nr_of_repetitions), active: optionalBool(a.active), applyRules: optionalBool(a.apply_rules), notes: optionalText(a.notes),
    repetitions: array(a.repetitions).map(value => {
      const r = record(value);
      return { type: text(r.type), moment: optionalText(r.moment) ?? "", skip: optionalInteger(r.skip), weekend: optionalInteger(r.weekend), description: optionalText(r.description), occurrences: r.occurrences == null ? [] : array(r.occurrences).map(v => text(v)) };
    }),
    transactions: array(a.transactions).map(value => {
      const t = record(value);
      return { id: text(t.id), description: text(t.description), amount: decimalString(t.amount), sourceId: optionalText(t.source_id), sourceName: optionalText(t.source_name), destinationId: optionalText(t.destination_id), destinationName: optionalText(t.destination_name), categoryId: optionalText(t.category_id), categoryName: optionalText(t.category_name), foreignCurrency: optionalText(t.foreign_currency_code), foreignAmount: optionalText(t.foreign_amount), currency: { code: optionalText(t.currency_code), symbol: optionalText(t.currency_symbol), decimalPlaces: optionalInteger(t.currency_decimal_places) } };
    }),
  };
}
export type Recurrence = ReturnType<typeof mapRecurrence>;
