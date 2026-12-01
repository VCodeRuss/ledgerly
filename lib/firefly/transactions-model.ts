import { groupMutationRestriction } from "./transaction-status";
import type { Transaction, TransactionSplit } from "./mappers";
import { absoluteDecimal, addDecimal, compareDecimal, decimalString } from "../money/decimal";
import type { components } from "./generated/schema";
import { calendarDay, inCalendarRange, localDay, shiftDay, validDay } from "./calendar-date";

export type Filters = { search: string; start: string; end: string; account: string; category: string; tag: string; type: "" | "withdrawal" | "deposit" | "transfer"; min: string; max: string; currency: string; descriptionExact: string; notes: string; internalReference: string; externalId: string };
export const emptyFilters: Filters = { search: "", start: "", end: "", account: "", category: "", tag: "", type: "", min: "", max: "", currency: "", descriptionExact: "", notes: "", internalReference: "", externalId: "" };
export function filterError(f: Filters) {
  if (Object.values(f).some(v=>typeof v!=="string" || v.length>255 || /[\x00-\x1f\x7f]/.test(v))) return "Filter values must be at most 255 characters and contain no control characters.";
  if (!["","withdrawal","deposit","transfer"].includes(f.type)) return "Choose a supported transaction type.";
  if (f.start && f.end && f.start > f.end) return "Start date must be before end date.";
  if ([f.start, f.end].some(v => v && !validDay(v))) return "Enter a valid date.";
  for (const v of [f.min, f.max]) if (v && !/^\d+(?:\.\d+)?$/.test(v)) return "Enter positive decimal amounts without commas.";
  if (f.min && f.max && compareDecimal(f.min, f.max) > 0) return "The minimum amount must not exceed the maximum amount.";
  if (new URLSearchParams({query:searchQuery(f)}).toString().length>16_000) return "The search is too long. Shorten your filters.";
  return null;
}
function quoted(v: string) { return JSON.stringify(v); }
export function searchQuery(f: Filters) {
  const terms: string[] = [];
  if (f.descriptionExact.trim()) terms.push(`description_is:${quoted(f.descriptionExact.trim())}`);
  if (f.notes.trim()) terms.push(`notes_contains:${quoted(f.notes.trim())}`);
  if (f.internalReference.trim()) terms.push(`internal_reference_is:${quoted(f.internalReference.trim())}`);
  if (f.externalId.trim()) terms.push(`external_id_is:${quoted(f.externalId.trim())}`);
  if (f.search.trim()) terms.push(`description_contains:${quoted(f.search.trim())}`);
  if (f.account) terms.push(`account_id:${quoted(f.account)}`);
  if (f.category) terms.push(`category_is:${quoted(f.category)}`);
  if (f.tag) terms.push(`tag_is:${quoted(f.tag)}`);
  if (f.type) terms.push(`type:${f.type}`);
  if (f.min) terms.push(`amount_more:${decimalString(f.min)}`);
  if (f.max) terms.push(`amount_less:${decimalString(f.max)}`);
  if (f.currency) terms.push(`currency_is:${quoted(f.currency)}`);
  // Only use search for non-date filters. Widen search by a day on either side;
  // the presentation layer enforces the exact inclusive range on returned splits.
  if (terms.length) {
    if (f.start && f.start !== "0001-01-01") terms.push(`date_after:${shiftDay(f.start, -1)}`);
    if (f.end && f.end !== "9999-12-31") terms.push(`date_before:${shiftDay(f.end, 1)}`);
  }
  return terms.join(" ");
}
export function rangeForPeriod(period: string, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  if (period === "This year") start.setMonth(0, 1);
  if (period === "Last 30 days") { start.setTime(now.getTime()); start.setDate(start.getDate() - 29); }
  const end = period === "This month" ? new Date(now.getFullYear(), now.getMonth() + 1, 0) : period === "This year" ? new Date(now.getFullYear(), 11, 31) : now;
  return { start: localDay(start), end: localDay(end) };
}
// Search can return different matching journals of the same group on different pages.
// Merge identified journals, never assume a search result is a complete group.
export function uniqueGroups(groups: Transaction[]) {
  const merged = new Map<string, Transaction>();
  for (const group of groups) {
    const previous = merged.get(group.id);
    if (!previous) { merged.set(group.id, group); continue; }
    const splits = new Map(previous.splits.map((s,i)=>[s.journalId ?? `missing:${i}`,s]));
    group.splits.forEach((s,i)=>splits.set(s.journalId ?? `missing:${i}`,s));
    merged.set(group.id,{...group,splits:[...splits.values()]});
  }
  return [...merged.values()];
}
const folded = (value: string | null | undefined) => (value ?? "").toLowerCase();
export function matchesSplit(s: TransactionSplit, f: Filters) {
  const contains = (value: string | null | undefined, term: string) => !term.trim() || folded(value).includes(folded(term.trim()));
  const equals = (value: string | null | undefined, term: string) => !term.trim() || folded(value) === folded(term.trim());
  return inCalendarRange(s.date, f) && contains(s.description,f.search) && equals(s.description,f.descriptionExact)
    && contains(s.notes,f.notes) && equals(s.references?.internal_reference,f.internalReference) && equals(s.references?.external_id,f.externalId)
    && (!f.account || s.source.id===f.account || s.destination.id===f.account) && equals(s.category.name,f.category)
    && (!f.tag || s.tags.some(t=>equals(t,f.tag))) && (!f.type || s.type===f.type) && equals(s.currency.code,f.currency)
    && (!f.min || compareDecimal(absoluteDecimal(s.amount),f.min)>=0) && (!f.max || compareDecimal(absoluteDecimal(s.amount),f.max)<=0);
}
export type TransactionRow = { key: string; group: Transaction; split: TransactionSplit; day: string };
export function transactionRows(groups: Transaction[], f: Filters): TransactionRow[] {
  return uniqueGroups(groups).flatMap(group => group.splits.map((split, i) => ({ key: `${group.id}:${split.journalId ?? i}`, group, split, day: calendarDay(split.date) })))
    .filter(r => matchesSplit(r.split, f))
    .sort((a,b) => b.day.localeCompare(a.day) || b.split.date.localeCompare(a.split.date));
}
export function dailyTotals(rows: TransactionRow[]) {
  const totals = new Map<string, { currency: TransactionSplit["currency"]; incoming: string; outgoing: string }>();
  for (const {split} of rows) {
    if (!split.currency.code || !["deposit", "withdrawal"].includes(split.type)) continue;
    const key = split.currency.code;
    const current = totals.get(key) ?? { currency: split.currency, incoming: "0", outgoing: "0" };
    if (split.type === "deposit") current.incoming = addDecimal(current.incoming, absoluteDecimal(split.amount));
    else current.outgoing = addDecimal(current.outgoing, absoluteDecimal(split.amount));
    totals.set(key, current);
  }
  return [...totals.values()];
}
export type DisplayRow = { kind: "day"; key: string; day: string; rows: TransactionRow[] } | { kind: "transaction"; key: string; row: TransactionRow };
export function displayRows(rows: TransactionRow[]): DisplayRow[] {
  const days = new Map<string, TransactionRow[]>();
  for (const row of rows) { const list = days.get(row.day) ?? []; list.push(row); days.set(row.day, list); }
  return [...days].flatMap(([day, list]): DisplayRow[] => [{ kind: "day", key: `day:${day}`, day, rows: list }, ...list.map((row): DisplayRow => ({kind:"transaction",key:row.key,row}))]);
}
export function editableGroup(group: Transaction) { return groupMutationRestriction(group) === null; }
export type GroupChange = { kind: "category"; categoryId: string; journalId?: string } | { kind: "tag"; tag: string };
export function metadataBody(group: Transaction, change: GroupChange): components["schemas"]["TransactionUpdate"] {
  const restriction = groupMutationRestriction(group);
  if (restriction) throw new Error(restriction);
  if (group.splits.length > 1 && !group.title) throw new Error("The split group is missing its required title. No changes were submitted.");
  if (change.kind === "category" && change.journalId && !group.splits.some(s => s.journalId === change.journalId)) throw new Error("The transaction split no longer exists.");
  return { apply_rules: false, fire_webhooks: false, ...(group.title ? {group_title: group.title} : {}), transactions: group.splits.map(s => ({
    transaction_journal_id: s.journalId!,
    ...(change.kind === "category" && (!change.journalId || change.journalId === s.journalId) ? { category_id: change.categoryId } : {}),
    ...(change.kind === "tag" ? { tags: [...new Set([...s.tags, change.tag])] } : {}),
  })) };
}
