import type { components } from "./generated/schema";
import { exactReportRange, shiftDay, validDay, type CalendarRange } from "./calendar-date";

// M3.5b: offline geometry candidates only. The existing disposable planner is unchanged.
// Strict raw shape allowlist derived from the proven M3.2 planner; new shapes require live verification.
import type { FlagAssociationEvidence } from "./reconciliation-flag-plan";
import { sameBatchSnapshot } from "./reconciliation-batch-snapshot";
import { MAX_RECONCILIATION_GROUPS } from "./reconciliation-batch-progress";
type Update = components["schemas"]["TransactionUpdate"];
type SplitUpdate = components["schemas"]["TransactionSplitUpdate"];
type RecordValue = Record<string, unknown>;
const record = (value: unknown): value is RecordValue => value !== null && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const id = (value: unknown): value is string => typeof value === "string" && /^[1-9]\d{0,15}$/.test(value);
const text = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.trim() === value;
const timestamp = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value) && validDay(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
// Positive two-decimal PHP/USD values, possibly padded with backend trailing zeros.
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
  transaction_journal_id: string; type: "transfer" | "deposit" | "withdrawal"; date: string; amount: string; description: string; order: number; currency_id: string; source_id: string; destination_id: string; notes: string | null; reconciled: boolean; currency_code: "PHP" | "USD"; source_name: string; destination_name: string; source_type: string; destination_type: string;
} {
  if (!record(value) || !exactKeys(value, splitKeys)) return false;
  const s = value;
  return id(s.user) && id(s.transaction_journal_id) && (s.type === "transfer" || s.type === "deposit" || s.type === "withdrawal") && timestamp(s.date) && s.order === order && s.object_has_currency_setting === true &&
    id(s.currency_id) && (s.currency_code === "PHP" || s.currency_code === "USD") && s.currency_decimal_places === 2 && text(s.currency_name) && text(s.currency_symbol) &&
    id(s.primary_currency_id) && typeof s.primary_currency_code === "string" && /^[A-Z]{3}$/.test(s.primary_currency_code) && text(s.primary_currency_name) && text(s.primary_currency_symbol) && s.primary_currency_decimal_places === 2 &&
    amount(s.amount) && text(s.description) && (s.notes === null || text(s.notes)) && id(s.source_id) && id(s.destination_id) && s.source_id !== s.destination_id &&
    (s.type === "transfer" ? s.source_type === "Asset account" && s.destination_type === "Asset account" : s.type === "deposit" ? s.source_type === "Revenue account" && s.destination_type === "Asset account" : s.source_type === "Asset account" && s.destination_type === "Expense account") && text(s.source_name) && text(s.destination_name) &&
    typeof s.reconciled === "boolean" && s.has_attachments === false && Array.isArray(s.tags) && s.tags.length === 0 && absentFields.every(key => s[key] === null) &&
    typeof s.import_hash_v2 === "string" && /^[a-f0-9]{64}$/.test(s.import_hash_v2) &&
    [s.source_balance_after, s.destination_balance_after].every(v => typeof v === "string" && /^-?\d+(?:\.\d+)?$/.test(v)) &&
    s.source_balance_dirty === false && s.destination_balance_dirty === false && s.pc_amount === null && s.pc_source_balance_after === null && s.pc_destination_balance_after === null;
}
export const MAX_RECONCILIATION_JOURNALS = 100;
const MAX_GROUP_JOURNALS = 10;
type Split = RecordValue & { transaction_journal_id: string; type: "transfer" | "deposit" | "withdrawal"; date: string; amount: string; description: string; order: number; currency_id: string; source_id: string; destination_id: string; notes: string | null; reconciled: boolean; currency_code: "PHP" | "USD"; source_name: string; destination_name: string; source_type: string; destination_type: string };
function validGroup(value: unknown) {
  if (!record(value) || !exactKeys(value, ["id", "attributes"]) || !id(value.id) || !record(value.attributes)) return null;
  const a = value.attributes;
  if (!exactKeys(a, ["created_at", "updated_at", "user", "user_group", "group_title", "transactions"]) || !timestamp(a.created_at) || !timestamp(a.updated_at) || !id(a.user) || !id(a.user_group) || !Array.isArray(a.transactions) || a.transactions.length < 1 || a.transactions.length > MAX_GROUP_JOURNALS) return null;
  if (a.transactions.length === 1 ? a.group_title !== null && a.group_title !== "" && !text(a.group_title) : !text(a.group_title)) return null;
  const splits = Array.from(a.transactions);
  if (!splits.every((row, order) => validSplit(row, order))) return null;
  const rows = splits as Split[];
  if (new Set(rows.map(s => s.transaction_journal_id)).size !== rows.length || rows.some(s => s.user !== a.user)) return null;
  if (!rows.every(s => ["type", "currency_id", "currency_code", "currency_name", "currency_symbol", "primary_currency_id", "primary_currency_code", "primary_currency_name", "primary_currency_symbol"].every(key => s[key] === rows[0][key]))) return null;
  return { groupId: value.id, title: a.group_title as string | null, user: a.user, userGroup: a.user_group, splits: rows };
}

export type GeometryCandidate = { status: "candidate"; groupId: string; journalIds: string[]; body: Update };
type GeometryBlocked = { status: "blocked"; reason: "unsupported-group" | "stale-group" | "invalid-selection" | "unverified-associations" | "invalid-statement" | "stale-statement" | "unsupported-endpoint" | "difference" | "incomplete-evidence" };
const blocked = (reason: GeometryBlocked["reason"]): GeometryBlocked => ({ status: "blocked", reason });
function associationsMatch(group: NonNullable<ReturnType<typeof validGroup>>, associations: FlagAssociationEvidence) {
  const links = associations?.journalLinks;
  return associations?.groupId === group.groupId && associations.goalEvents?.complete === true && Array.isArray(associations.goalEvents.ids) && associations.goalEvents.ids.length === 0 && Array.isArray(links) && links.length === group.splits.length && group.splits.every(s => links.filter(link => link?.journalId === s.transaction_journal_id && link.complete === true && Array.isArray(link.ids) && link.ids.length === 0).length === 1);
}
function candidate(group: NonNullable<ReturnType<typeof validGroup>>, selected: Set<string>, target: boolean): GeometryCandidate {
  const transactions: SplitUpdate[] = group.splits.map(s => ({ transaction_journal_id: s.transaction_journal_id, type: s.type, date: s.date, amount: s.amount, description: s.description, order: s.order, currency_id: s.currency_id, source_id: s.source_id, destination_id: s.destination_id, notes: s.notes, reconciled: selected.has(s.transaction_journal_id) ? target : s.reconciled }));
  return { status: "candidate", groupId: group.groupId, journalIds: group.splits.filter(s => selected.has(s.transaction_journal_id)).map(s => s.transaction_journal_id), body: { group_title: group.title, apply_rules: false, fire_webhooks: false, transactions } };
}
/** Full group candidate, never a permission to submit. All siblings preserved. */
export function planExpandedApply(preview: unknown, fresh: unknown, journalIds: readonly string[], associations: FlagAssociationEvidence): GeometryCandidate | GeometryBlocked {
  const prior = validGroup(preview), current = validGroup(fresh);
  if (!prior || !current) return blocked("unsupported-group");
  if (!same(preview, fresh)) return blocked("stale-group");
  if (!Array.isArray(journalIds) || !journalIds.length || journalIds.length > current.splits.length || !Array.from(journalIds).every(id) || new Set(journalIds).size !== journalIds.length || journalIds.some(j => !current.splits.some(s => s.transaction_journal_id === j && s.reconciled === false))) return blocked("invalid-selection");
  if (!associationsMatch(current, associations)) return blocked("unverified-associations");
  return candidate(current, new Set(journalIds), true);
}

/** The future durable adapter must authenticate the saved apply record and independently
 * prove its successful full readback. A candidate alone is not an undo authorization. */
export function planExpandedRecordedUndo(before: unknown, saved: GeometryCandidate, fresh: unknown, originalAssociations: FlagAssociationEvidence, freshAssociations: FlagAssociationEvidence): GeometryCandidate | GeometryBlocked {
  if (!saved || saved.status !== "candidate") return blocked("invalid-selection");
  const original = planExpandedApply(before, before, saved.journalIds, originalAssociations);
  const current = validGroup(fresh);
  if (original.status !== "candidate" || !same(original, saved) || !current || !record(before) || !record(before.attributes) || !record(fresh) || !record(fresh.attributes)) return blocked("unsupported-group");
  if (!associationsMatch(current, freshAssociations) || !same(originalAssociations, freshAssociations)) return blocked("unverified-associations");
  const expected = structuredClone(before);
  const a = expected.attributes as RecordValue;
  a.updated_at = fresh.attributes.updated_at;
  for (const row of a.transactions as Split[]) if (saved.journalIds.includes(row.transaction_journal_id)) row.reconciled = true;
  if (!same(expected, fresh)) return blocked("stale-group");
  return candidate(current, new Set(saved.journalIds), false);
}

/** Offline transport candidate for the exact mixed-flag split-deposit shape.
 * Keep the original full Apply and Undo candidates for review, digest and readback.
 * The future writer must bind this separately derived body to its approved manifest,
 * authenticate the original Apply record for Undo, and use complete fresh evidence.
 * This function grants no permission to send a request. */
export function planMixedDepositWireBody(input: {
  direction: "apply" | "undo";
  before: unknown;
  fresh: unknown;
  originalApply: GeometryCandidate;
  reviewed: GeometryCandidate;
  originalAssociations: FlagAssociationEvidence;
  freshAssociations: FlagAssociationEvidence;
}): { status: "candidate"; body: Update } | GeometryBlocked {
  const { direction, before, fresh, originalApply, reviewed, originalAssociations, freshAssociations } = input;
  const original = validGroup(before);
  if (!original || original.splits.length !== 2 || !text(original.title) || original.splits.some(s => s.type !== "deposit")) return blocked("unsupported-group");
  const selected = original.splits.filter(s => !s.reconciled);
  if (selected.length !== 1 || !same(originalApply?.journalIds, [selected[0].transaction_journal_id])) return blocked("invalid-selection");
  const rebuilt = planExpandedApply(before, before, originalApply.journalIds, originalAssociations);
  if (rebuilt.status !== "candidate" || !same(rebuilt, originalApply) || !same(originalAssociations, freshAssociations)) return blocked("unverified-associations");
  const planned = direction === "apply"
    ? planExpandedApply(before, fresh, rebuilt.journalIds, freshAssociations)
    : direction === "undo"
      ? planExpandedRecordedUndo(before, rebuilt, fresh, originalAssociations, freshAssociations)
      : blocked("invalid-selection");
  if (planned.status !== "candidate") return planned;
  if (!same(planned, reviewed)) return blocked("stale-group");
  // Firefly 6.7.8 GroupValidation::preventUpdateReconciled rejects these keys
  // when any existing sibling is cleared and the submitted row remains/turns true.
  // Omit keys, not null values. No other difference from the reviewed full body.
  const body = structuredClone(planned.body);
  for (const row of body.transactions ?? []) {
    if (row.reconciled === true) {
      delete row.amount;
      delete row.currency_id;
      delete row.source_id;
      delete row.destination_id;
    }
  }
  return { status: "candidate", body };
}

// These snapshots are server-owned inputs to a future adapter. Completeness
// cannot be inferred from an array; every read must succeed independently.
type Endpoint = { id: string; attributes: RecordValue };
type DatedBalance = { accountId: string; day: string; currencyCode: string; amount: string };
export type ExpandedSnapshot = {
  complete: boolean; accountId: string; userId: string; userGroupId: string;
  range: CalendarRange; today: string; opening: DatedBalance; closing: DatedBalance;
  groups: readonly unknown[]; endpoints: readonly Endpoint[]; associations: readonly FlagAssociationEvidence[];
};
export type ExpandedRequest = { accountId: string; range: CalendarRange; today: string; statementEndingBalance: string; selectedJournalIds: readonly string[] };
// Strict two-decimal bounded input, exact integer cents. No rounding or floating-point money.
function cents(v: unknown): bigint | null {
  if (typeof v !== "string" || !/^-?\d{1,12}(?:\.\d{1,2}0{0,10})?$/.test(v)) return null;
  const [whole, fraction = ""] = v.replace(/^-/, "").split(".");
  const value = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0").slice(0, 2));
  return v.startsWith("-") ? -value : value;
}
function matchingEndpoint(e: Endpoint, s: Split, side: "source" | "destination") {
  const a = e.attributes;
  const type = s[`${side}_type`];
  return e.id === s[`${side}_id`] && a.name === s[`${side}_name`] && a.active === true && a.type === (type === "Asset account" ? "asset" : type === "Revenue account" ? "revenue" : "expense") &&
    // Counterparty accounts may use the default currency. Require currency identity
    // on monetary asset endpoints, not on the revenue/expense classification.
    (type !== "Asset account" || (a.object_has_currency_setting === true && a.currency_id === s.currency_id && a.currency_code === s.currency_code && a.currency_decimal_places === 2));
}
export type ExpandedReview = GeometryBlocked | { status: "candidate"; groups: GeometryCandidate[] };
/** Offline preflight for closed, complete statements. Every group must be fully
 * in range and touch the selected asset on every journal. Mixed directions and
 * different counterparties across groups are allowed. Existing cleared rows
 * contribute to the cleared balance but are never reselected. That accounting
 * interpretation is a candidate for native comparison, not yet live parity. */
export function planExpandedStatement(preview: ExpandedSnapshot, fresh: ExpandedSnapshot, request: ExpandedRequest): ExpandedReview {
  try {
    const { accountId, range, today, selectedJournalIds } = request;
    exactReportRange(range, today);
    if (!id(accountId) || range.start >= range.end || range.end >= today || !Array.isArray(selectedJournalIds) || !selectedJournalIds.length || selectedJournalIds.length > MAX_RECONCILIATION_JOURNALS || !Array.from(selectedJournalIds).every(id) || new Set(selectedJournalIds).size !== selectedJournalIds.length) return blocked("invalid-statement");
    if (preview.complete !== true || fresh.complete !== true) return blocked("incomplete-evidence");
    if (!sameBatchSnapshot(preview, fresh)) return blocked("stale-statement");
    if (fresh.accountId !== accountId || !id(fresh.userId) || !id(fresh.userGroupId) || !same(fresh.range, range) || fresh.today !== today || !Array.isArray(fresh.groups) || !fresh.groups.length || fresh.groups.length > MAX_RECONCILIATION_GROUPS || !Array.isArray(fresh.endpoints) || !Array.isArray(fresh.associations) || fresh.associations.length !== fresh.groups.length) return blocked("invalid-statement");
    const { opening, closing } = fresh;
    const currency = opening.currencyCode;
    const start = cents(opening.amount), end = cents(closing.amount), statement = cents(request.statementEndingBalance);
    if ((currency !== "PHP" && currency !== "USD") || opening.accountId !== accountId || closing.accountId !== accountId || closing.currencyCode !== currency || opening.day !== shiftDay(range.start, -1) || closing.day !== range.end || start === null || end === null || statement === null) return blocked("invalid-statement");
    const endpoints = new Map<string, Endpoint>();
    for (const e of fresh.endpoints) {
      if (!id(e.id) || !record(e.attributes) || endpoints.has(e.id)) return blocked("unsupported-endpoint");
      endpoints.set(e.id, e);
    }
    if (endpoints.size > MAX_RECONCILIATION_JOURNALS * 2) return blocked("unsupported-endpoint");
    const groupIds = new Set<string>(), journalIds = new Set<string>(), usedEndpoints = new Set<string>(), selected = new Set(selectedJournalIds), found = new Set<string>();
    let all = start, cleared = start;
    const plans: GeometryCandidate[] = [];
    for (const raw of fresh.groups) {
      const g = validGroup(raw);
      if (!g || g.user !== fresh.userId || g.userGroup !== fresh.userGroupId || groupIds.has(g.groupId)) return blocked("unsupported-group");
      groupIds.add(g.groupId);
      const links = fresh.associations.filter(a => a.groupId === g.groupId);
      if (links.length !== 1 || !associationsMatch(g, links[0])) return blocked("unverified-associations");
      const local: string[] = [];
      for (const s of g.splits) {
        const j = s.transaction_journal_id, day = s.date.slice(0, 10), incoming = s.destination_id === accountId, outgoing = s.source_id === accountId;
        if (journalIds.has(j) || journalIds.size >= MAX_RECONCILIATION_JOURNALS || incoming === outgoing || day < range.start || day > range.end || s.currency_code !== currency) return blocked("unsupported-group");
        journalIds.add(j);
        const source = endpoints.get(s.source_id), destination = endpoints.get(s.destination_id);
        if (!source || !destination || !matchingEndpoint(source, s, "source") || !matchingEndpoint(destination, s, "destination")) return blocked("unsupported-endpoint");
        usedEndpoints.add(s.source_id); usedEndpoints.add(s.destination_id);
        const value = cents(s.amount);
        if (value === null || value <= BigInt(0)) return blocked("unsupported-group");
        const movement = incoming ? value : -value;
        all += movement;
        if (selected.has(j)) {
          if (s.reconciled) return blocked("invalid-selection");
          local.push(j); found.add(j);
        }
        if (s.reconciled || selected.has(j)) cleared += movement;
      }
      if (local.length) {
        const plan = planExpandedApply(raw, raw, local, links[0]);
        if (plan.status !== "candidate") return plan;
        plans.push(plan);
      }
    }
    if (usedEndpoints.size !== endpoints.size) return blocked("unsupported-endpoint");
    if (found.size !== selected.size) return blocked("invalid-selection");
    if (all !== end || cleared !== statement) return blocked("difference");
    return { status: "candidate", groups: plans };
  } catch { return blocked("incomplete-evidence"); }
}

/** Derive only the outbound flag mutation. The caller must authenticate the full
 * reserved snapshot/plan and recorded Apply, independently read back every field,
 * and enforce the production eligibility/transport gate. No authorization here. */
export function planMinimalReconciliationWireBody(input: {
  direction: "apply" | "undo";
  before: unknown;
  fresh: unknown;
  originalApply: GeometryCandidate;
  reviewed: GeometryCandidate;
  originalAssociations: FlagAssociationEvidence;
  freshAssociations: FlagAssociationEvidence;
}): { status: "candidate"; body: Update } | GeometryBlocked {
  const { direction, before, fresh, originalApply, reviewed, originalAssociations, freshAssociations } = input;
  const group = validGroup(before);
  if (!group || !originalApply || originalApply.status !== "candidate") return blocked("unsupported-group");
  const rebuilt = planExpandedApply(before, before, originalApply.journalIds, originalAssociations);
  if (rebuilt.status !== "candidate" || !same(rebuilt, originalApply) || !same(originalAssociations, freshAssociations)) return blocked("unverified-associations");
  const planned = direction === "apply" ? planExpandedApply(before, fresh, rebuilt.journalIds, freshAssociations)
    : direction === "undo" ? planExpandedRecordedUndo(before, rebuilt, fresh, originalAssociations, freshAssociations)
      : blocked("invalid-selection");
  if (planned.status !== "candidate") return planned;
  if (!same(planned, reviewed)) return blocked("stale-group");
  const selected = new Set(planned.journalIds);
  // GroupUpdateService preserves ID-only rows; omitted rows may be deleted.
  // Single group title is deliberately omitted; split title is required by validation.
  return { status: "candidate", body: {
    ...(group.splits.length > 1 ? { group_title: group.title } : {}),
    apply_rules: false, fire_webhooks: false,
    transactions: group.splits.map(row => selected.has(row.transaction_journal_id)
      ? { transaction_journal_id: row.transaction_journal_id, reconciled: direction === "apply" }
      : { transaction_journal_id: row.transaction_journal_id }),
  } };
}
