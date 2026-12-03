import type { components } from "./generated/schema";
import { validDay } from "./calendar-date";

// M3.2a: candidate construction only. Never use this as write authorization.
// The proven complete preservation shape is a named two-journal PHP transfer,
// shared asset endpoints, exactly one selected false flag and an untouched sibling.
type Update = components["schemas"]["TransactionUpdate"];
type SplitUpdate = components["schemas"]["TransactionSplitUpdate"];
type RecordValue = Record<string, unknown>;
const record = (value: unknown): value is RecordValue => value !== null && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const id = (value: unknown): value is string => typeof value === "string" && /^[1-9]\d*$/.test(value);
const text = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.trim() === value;
const timestamp = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value) && validDay(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
// Positive two-decimal PHP values, possibly padded with backend trailing zeros.
// Never coerce monetary strings to JS numbers.
const amount = (value: unknown): value is string => typeof value === "string" && /^\d{1,12}(?:\.\d{1,2}0{0,10})?$/.test(value) && /[1-9]/.test(value);
const exactKeys = (value: RecordValue, keys: readonly string[]) => Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const absentFields = [
  "foreign_currency_id", "foreign_currency_code", "foreign_currency_name", "foreign_currency_symbol", "foreign_currency_decimal_places", "foreign_amount", "pc_foreign_amount",
  "source_iban", "destination_iban", "budget_id", "budget_name", "category_id", "category_name", "bill_id", "bill_name", "subscription_id", "subscription_name",
  "internal_reference", "external_id", "original_source", "recurrence_id", "recurrence_total", "recurrence_count", "external_url",
  "sepa_cc", "sepa_ct_op", "sepa_ct_id", "sepa_db", "sepa_country", "sepa_ep", "sepa_ci", "sepa_batch_id", "interest_date", "book_date", "process_date", "due_date", "payment_date", "invoice_date", "longitude", "latitude", "zoom_level",
] as const;
const splitKeys = [
  "user", "transaction_journal_id", "type", "date", "order", "object_has_currency_setting", "currency_id", "currency_code", "currency_name", "currency_symbol", "currency_decimal_places",
  "primary_currency_id", "primary_currency_code", "primary_currency_name", "primary_currency_symbol", "primary_currency_decimal_places", "amount", "pc_amount", "source_balance_after", "pc_source_balance_after", "destination_balance_after", "pc_destination_balance_after", "source_balance_dirty", "destination_balance_dirty", "description", "source_id", "source_name", "source_type", "destination_id", "destination_name", "destination_type", "reconciled", "notes", "tags", "import_hash_v2", "has_attachments", ...absentFields,
] as const;
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (record(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
function same(a: unknown, b: unknown) { return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b)); }
function validSplit(value: unknown, order: number): value is RecordValue & {
  transaction_journal_id: string; type: "transfer"; date: string; amount: string; description: string; order: number; currency_id: string; source_id: string; destination_id: string; notes: string;
} {
  if (!record(value) || !exactKeys(value, splitKeys)) return false;
  const s = value;
  return id(s.user) && id(s.transaction_journal_id) && s.type === "transfer" && timestamp(s.date) && s.order === order && s.object_has_currency_setting === true &&
    id(s.currency_id) && s.currency_code === "PHP" && s.currency_decimal_places === 2 && text(s.currency_name) && text(s.currency_symbol) &&
    id(s.primary_currency_id) && typeof s.primary_currency_code === "string" && /^[A-Z]{3}$/.test(s.primary_currency_code) && text(s.primary_currency_name) && text(s.primary_currency_symbol) && s.primary_currency_decimal_places === 2 &&
    amount(s.amount) && text(s.description) && text(s.notes) && id(s.source_id) && id(s.destination_id) && s.source_id !== s.destination_id &&
    s.source_type === "Asset account" && s.destination_type === "Asset account" && text(s.source_name) && text(s.destination_name) &&
    s.reconciled === false && s.has_attachments === false && Array.isArray(s.tags) && s.tags.length === 0 && absentFields.every(key => s[key] === null) &&
    typeof s.import_hash_v2 === "string" && /^[a-f0-9]{64}$/.test(s.import_hash_v2) &&
    [s.source_balance_after, s.destination_balance_after].every(v => typeof v === "string" && /^-?\d+(?:\.\d+)?$/.test(v)) &&
    s.source_balance_dirty === false && s.destination_balance_dirty === false && s.pc_amount === null && s.pc_source_balance_after === null && s.pc_destination_balance_after === null;
}
function validGroup(value: unknown) {
  if (!record(value) || !exactKeys(value, ["id", "attributes"]) || !id(value.id) || !record(value.attributes)) return null;
  const a = value.attributes;
  if (!exactKeys(a, ["created_at", "updated_at", "user", "user_group", "group_title", "transactions"]) || !timestamp(a.created_at) || !timestamp(a.updated_at) || !id(a.user) || !id(a.user_group) || !text(a.group_title) || !Array.isArray(a.transactions) || a.transactions.length !== 2) return null;
  const [first, second] = a.transactions;
  if (!validSplit(first, 0) || !validSplit(second, 1) || first.transaction_journal_id === second.transaction_journal_id || first.user !== a.user || second.user !== a.user) return null;
  if (!["source_id", "destination_id", "currency_id", "currency_code", "currency_name", "currency_symbol", "primary_currency_id", "primary_currency_code", "primary_currency_name", "primary_currency_symbol", "date", "source_name", "destination_name"].every(key => first[key] === second[key])) return null;
  return { groupId: value.id, title: a.group_title, splits: [first, second] };
}

// Caller must actually establish complete, empty association lists for the
// same group and BOTH journals. These assertions are not read proofs by themselves.
export type FlagAssociationEvidence = {
  groupId: string;
  goalEvents: { complete: boolean; ids: readonly string[] };
  journalLinks: readonly { journalId: string; complete: boolean; ids: readonly string[] }[];
};
export type FlagPlan =
  | { status: "blocked"; reason: "unsupported-group" | "invalid-selection" | "stale-group" | "unverified-associations" }
  | { status: "candidate"; groupId: string; journalId: string; body: Update };

/** This pure function takes raw, complete group-detail projections {id, attributes}.
 * The preview and fresh read must match exactly (including updated_at); no title
 * normalization or omitted metadata exceptions. Only one selected journal is
 * a candidate. No statement matching, account authorization, transport, correction,
 * recovery, or production proxy changes are provided in this increment. */
export function planReconciliationFlag(preview: unknown, fresh: unknown, journalId: string, associations: FlagAssociationEvidence): FlagPlan {
  const prior = validGroup(preview), current = validGroup(fresh);
  if (!prior || !current) return { status: "blocked", reason: "unsupported-group" };
  if (!same(preview, fresh)) return { status: "blocked", reason: "stale-group" };
  if (!id(journalId) || !current.splits.some(s => s.transaction_journal_id === journalId)) return { status: "blocked", reason: "invalid-selection" };
  const links = associations?.journalLinks;
  if (associations?.groupId !== current.groupId || associations.goalEvents?.complete !== true || !Array.isArray(associations.goalEvents.ids) || associations.goalEvents.ids.length !== 0 || !Array.isArray(links) || links.length !== 2 || !current.splits.every(s => links.filter(link => link?.journalId === s.transaction_journal_id && link.complete === true && Array.isArray(link.ids) && link.ids.length === 0).length === 1)) return { status: "blocked", reason: "unverified-associations" };
  const transactions: SplitUpdate[] = current.splits.map(s => ({
    transaction_journal_id: s.transaction_journal_id, type: s.type, date: s.date, amount: s.amount,
    description: s.description, order: s.order, currency_id: s.currency_id, source_id: s.source_id,
    destination_id: s.destination_id, notes: s.notes, reconciled: s.transaction_journal_id === journalId,
  }));
  return { status: "candidate", groupId: current.groupId, journalId, body: { group_title: current.title, apply_rules: false, fire_webhooks: false, transactions } };
}
