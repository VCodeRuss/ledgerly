import { mapSubscription } from "./index";
import { optionalText, optionalArray, text, resource } from "./read";

/** Keep the existing dashboard mapper compatible; this view also needs schedule metadata. */
export function mapSubscriptionDetail(raw: unknown) {
  const bill = mapSubscription(raw);
  const { attributes } = resource<"BillRead">(raw, "bills");
  return { ...bill, endDate: optionalText(attributes.end_date), renewalDate: optionalText(attributes.extension_date),
    expectedDates: optionalArray(attributes.pay_dates, value => text(value)) };
}
export type SubscriptionDetail = ReturnType<typeof mapSubscriptionDetail>;
