import { validDay } from "./calendar-date";

export const referenceTextFields = ["internal_reference", "external_id", "external_url"] as const;
export const referenceDateFields = ["interest_date", "book_date", "process_date", "due_date", "payment_date", "invoice_date"] as const;
export const referenceFields = [...referenceTextFields, ...referenceDateFields] as const;
export type ReferenceField = typeof referenceFields[number];
export type TransactionReferences = Record<ReferenceField, string | null>;
export type ReferenceForm = Record<ReferenceField, string>;
export const referenceLabels: Record<ReferenceField, string> = {
  internal_reference: "Internal reference", external_id: "External ID", external_url: "External URL",
  interest_date: "Interest date", book_date: "Book date", process_date: "Process date", due_date: "Due date", payment_date: "Payment date", invoice_date: "Invoice date",
};

// Keep URLs as text only; never fetch or render them as an executable link.
export function validReferenceUrl(value: unknown): value is string {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value) || /[\s\x00-\x1f\x7f\\]/.test(value)) return false;
  try { const url = new URL(value); return !!url.hostname && !url.username && !url.password && (url.protocol === "https:" || url.protocol === "http:"); }
  catch { return false; }
}
export function referenceForm(old?: TransactionReferences): ReferenceForm {
  const result = {} as ReferenceForm;
  for (const key of referenceTextFields) result[key] = old?.[key] ?? "";
  for (const key of referenceDateFields) {
    const day = old?.[key]?.slice(0, 10) ?? "";
    result[key] = validDay(day) ? day : "";
  }
  return result;
}
export function referenceError(form: ReferenceForm, old?: TransactionReferences): { field: ReferenceField; message: string } | null {
  const initial = referenceForm(old);
  for (const field of referenceFields) {
    const value = form[field];
    if (value === initial[field] || value === "") continue;
    if (field === "external_url" && !validReferenceUrl(value)) return {field, message: "Enter an absolute HTTP or HTTPS URL without credentials."};
    if ((referenceDateFields as readonly string[]).includes(field) && !validDay(value)) return {field, message: "Choose a valid date."};
  }
  return null;
}
/** Only changed fields are sent. Empty input is a clear on edit and omitted on create. */
export function referencePatch(form: ReferenceForm, old: TransactionReferences | undefined, toTimestamp: (day: string, previous?: string) => string): Partial<TransactionReferences> {
  const initial = referenceForm(old);
  const result: Partial<TransactionReferences> = {};
  for (const field of referenceFields) {
    const value = form[field];
    if (value === initial[field]) continue;
    if (value === "") { if (old) result[field] = null; continue; }
    result[field] = (referenceDateFields as readonly string[]).includes(field) ? toTimestamp(value, old?.[field] ?? undefined) : value;
  }
  return result;
}
