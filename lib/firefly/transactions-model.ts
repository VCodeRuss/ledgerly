import type { Transaction, TransactionSplit } from "./mappers";
import { absoluteDecimal, addDecimal, compareDecimal, decimalString } from "../money/decimal";
import type { components } from "./generated/schema";

export type Filters = { search: string; start: string; end: string; account: string; category: string; tag: string; type: "" | "withdrawal" | "deposit" | "transfer"; min: string; max: string; currency: string };
export const emptyFilters: Filters = { search: "", start: "", end: "", account: "", category: "", tag: "", type: "", min: "", max: "", currency: "" };
export function filterError(f: Filters) {
  if (f.start && f.end && f.start > f.end) return "Start date must be before end date.";
  if ([f.start, f.end].some(v => v && !/^\d{4}-\d{2}-\d{2}$/.test(v))) return "Enter a valid date.";
  for (const v of [f.min, f.max]) if (v && !/^\d+(?:\.\d+)?$/.test(v)) return "Enter positive decimal amounts without commas.";
  if (f.min && f.max && compareDecimal(f.min, f.max) >= 0) return "The lower amount must be less than the upper amount.";
  return null;
}
function quoted(v: string) { return JSON.stringify(v); }
function shiftedDay(day: string, offset: number) {
  const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10);
}
export function searchQuery(f: Filters) {
  const terms: string[] = [];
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
    if (f.start) terms.push(`date_after:${shiftedDay(f.start, -1)}`);
    if (f.end) terms.push(`date_before:${shiftedDay(f.end, 1)}`);
  }
  return terms.join(" ");
}
export function rangeForPeriod(period: string, now = new Date()) {
  const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  if (period === "This year") start.setMonth(0, 1);
  if (period === "Last 30 days") { start.setTime(now.getTime()); start.setDate(start.getDate() - 29); }
  const end = period === "This month" ? new Date(now.getFullYear(), now.getMonth() + 1, 0) : period === "This year" ? new Date(now.getFullYear(), 11, 31) : now;
  return { start: localDay(start), end: localDay(end) };
}
export function uniqueGroups(groups: Transaction[]) { return [...new Map(groups.map(g => [g.id, g])).values()]; }
export type TransactionRow = { key: string; group: Transaction; split: TransactionSplit; day: string };
export function transactionRows(groups: Transaction[], f: Filters): TransactionRow[] {
  return uniqueGroups(groups).flatMap(group => group.splits.map((split, i) => ({ key: `${group.id}:${split.journalId ?? i}`, group, split, day: split.date.slice(0, 10) })))
    .filter(r => (!f.start || r.day >= f.start) && (!f.end || r.day <= f.end))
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
export function editableGroup(group: Transaction) { return group.splits.every(s => ["withdrawal", "deposit", "transfer"].includes(s.type)); }
export type GroupChange = { kind: "category"; categoryId: string; journalId?: string } | { kind: "tag"; tag: string };
export function metadataBody(group: Transaction, change: GroupChange): components["schemas"]["TransactionUpdate"] {
  if (!editableGroup(group)) throw new Error("Special accounting transactions are read-only here.");
  if (group.splits.length > 1 && !group.title) throw new Error("The split group is missing its required title. No changes were submitted.");
  if (group.splits.some(s => !s.journalId || !/^[1-9]\d*$/.test(s.journalId))) throw new Error("A transaction journal ID is missing. No changes were submitted.");
  if (change.kind === "category" && change.journalId && !group.splits.some(s => s.journalId === change.journalId)) throw new Error("The transaction split no longer exists.");
  return { apply_rules: false, fire_webhooks: false, ...(group.title ? {group_title: group.title} : {}), transactions: group.splits.map(s => ({
    transaction_journal_id: s.journalId!,
    ...(change.kind === "category" && (!change.journalId || change.journalId === s.journalId) ? { category_id: change.categoryId } : {}),
    ...(change.kind === "tag" ? { tags: [...new Set([...s.tags, change.tag])] } : {}),
  })) };
}
