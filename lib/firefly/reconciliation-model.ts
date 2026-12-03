import { addDecimal, compareDecimal, decimalString, negateDecimal, subtractDecimal, type DecimalString } from "../money/decimal";
import { calendarDay, exactReportRange, shiftDay, validDay, type CalendarRange } from "./calendar-date";
import type { Account, Transaction, TransactionSplit } from "./mappers";

// Read-only input contract. Completeness and opening balance provenance must be
// established by the future reader, not inferred from a list or a current balance.
type StatementAccount = Pick<Account, "id" | "type" | "currency">;
type StatementJournal = Pick<TransactionSplit, "journalId" | "type" | "date" | "description" | "amount" | "currency" | "foreignAmount" | "foreignCurrency" | "source" | "destination" | "reconciled">;
type StatementGroup = Pick<Transaction, "id"> & { splits: readonly StatementJournal[] };
export type StatementInput = {
  account: StatementAccount;
  range: CalendarRange;
  today: string;
  statementEndingBalance: string;
  opening: { accountId: string; day: string; currencyCode: string; amount: string | null } | null;
  activity: { complete: boolean; accountId: string; range: CalendarRange; groups: readonly StatementGroup[] };
  selectedJournalIds: readonly string[];
};
export type StatementRow = Readonly<{ groupId: string; journalId: string; day: string; description: string; movement: DecimalString; selected: boolean }>;
type UnavailableReason = "statement-input" | "incomplete-activity" | "opening-balance" | "ambiguous-identity" | "invalid-journal" | "unsupported-journal" | "invalid-selection";
export type StatementResult =
  | { status: "unavailable"; reason: UnavailableReason; rows: readonly []; selectedMovement: null; calculatedEndingBalance: null; difference: null }
  | { status: "exact" | "difference"; currencyCode: string; rows: readonly StatementRow[]; selectedMovement: DecimalString; calculatedEndingBalance: DecimalString; difference: DecimalString };
const unavailable = (reason: UnavailableReason): StatementResult => ({ status: "unavailable", reason, rows: [], selectedMovement: null, calculatedEndingBalance: null, difference: null });
const validId = (id: unknown): id is string => typeof id === "string" && /^[1-9]\d*$/.test(id);
const validAmount = (amount: unknown): amount is string => typeof amount === "string" && /^-?\d+(?:\.\d+)?$/.test(amount);

/** Native reference sign: calculated ending balance minus statement ending balance.
 * The first model supports ordinary same-currency, unreconciled in-range journals
 * only. This is an arithmetic preview, never authorization to apply a flag. */
export function reconciliationStatement(input: StatementInput): StatementResult {
  const { account, range, today, opening, activity, selectedJournalIds } = input;
  const currencyCode = account.currency.code;
  if (!validId(account.id) || account.type !== "asset" || !currencyCode || !/^[A-Z]{3}$/.test(currencyCode) || !validAmount(input.statementEndingBalance)) return unavailable("statement-input");
  try { exactReportRange(range, today); } catch { return unavailable("statement-input"); }
  if (!activity.complete || activity.accountId !== account.id || activity.range.start !== range.start || activity.range.end !== range.end) return unavailable("incomplete-activity");
  if (!opening || opening.accountId !== account.id || opening.day !== shiftDay(range.start, -1) || opening.currencyCode !== currencyCode || !validAmount(opening.amount)) return unavailable("opening-balance");

  const selected = new Set(selectedJournalIds);
  if (selected.size !== selectedJournalIds.length || selectedJournalIds.some(id => !validId(id))) return unavailable("invalid-selection");
  const groupIds = new Set<string>(), journalIds = new Set<string>(), eligible = new Set<string>();
  const rows: StatementRow[] = [];
  let selectedMovement = decimalString("0");
  for (const group of activity.groups) {
    if (!validId(group.id) || groupIds.has(group.id) || !group.splits.length) return unavailable("ambiguous-identity");
    groupIds.add(group.id);
    for (const split of group.splits) {
      if (!validId(split.journalId) || journalIds.has(split.journalId)) return unavailable("ambiguous-identity");
      journalIds.add(split.journalId);
      // Preserve the backend's calendar date, not the browser's UTC conversion.
      const day = calendarDay(split.date);
      if (!validDay(day) || !/^(?:\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.test(split.date)) return unavailable("invalid-journal");
      if (!validId(split.source.id) || !validId(split.destination.id)) return unavailable("invalid-journal");
      const incoming = split.destination.id === account.id, outgoing = split.source.id === account.id;
      if ((!incoming && !outgoing) || day < range.start || day > range.end) continue;
      if (incoming && outgoing) return unavailable("invalid-journal");
      // Already-cleared rows, special entries and foreign amounts need their own
      // native comparison before they can participate in a statement calculation.
      if (split.reconciled !== false || !["deposit", "withdrawal", "transfer"].includes(split.type) || split.currency.code !== currencyCode || split.foreignAmount !== null || split.foreignCurrency.code !== null) return unavailable("unsupported-journal");
      if ((split.type === "deposit" && !incoming) || (split.type === "withdrawal" && !outgoing) || !validAmount(split.amount) || compareDecimal(split.amount, "0") <= 0) return unavailable("invalid-journal");
      const movement = incoming ? decimalString(split.amount) : negateDecimal(split.amount);
      const isSelected = selected.has(split.journalId);
      eligible.add(split.journalId);
      if (isSelected) selectedMovement = addDecimal(selectedMovement, movement);
      rows.push({ groupId: group.id, journalId: split.journalId, day, description: split.description, movement, selected: isSelected });
    }
  }
  if (selectedJournalIds.some(id => !eligible.has(id))) return unavailable("invalid-selection");
  const calculatedEndingBalance = addDecimal(opening.amount, selectedMovement);
  const difference = subtractDecimal(calculatedEndingBalance, input.statementEndingBalance);
  return { status: compareDecimal(difference, "0") === 0 ? "exact" : "difference", currencyCode, rows, selectedMovement, calculatedEndingBalance, difference };
}
