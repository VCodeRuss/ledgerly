import { createFireflyClient } from "./client";
import { AccountApiError } from "./accounts-api";
import { accountActivityQueryPeriod, calendarDay, exactReportRange, shiftDay, validDay, type CalendarRange } from "./calendar-date";
import { mapAccount, mapPage, mapSingle, mapTransaction, type Account, type Transaction } from "./mappers";
import { requireCompleteTransactionPages } from "./pagination";
import { reconciliationStatement, type StatementInput } from "./reconciliation-model";
import { compareDecimal } from "../money/decimal";

// Preserve the complete mapped records returned by the adapter for fresh-state
// comparisons. The arithmetic model itself consumes only its smaller projection.
export type StatementData = Omit<StatementInput, "selectedJournalIds" | "statementEndingBalance" | "account" | "activity"> & {
  account: Account;
  activity: Omit<StatementInput["activity"], "groups"> & { groups: readonly Transaction[] };
};
const validId = (id: string) => /^[1-9]\d*$/.test(id);
const incomplete = () => new Error("The complete reconciliation activity or dated balances could not be verified. Refresh or narrow the date range.");
function checked(data: unknown, error: unknown, response: Response) {
  if (!response.ok || data === undefined) throw new AccountApiError(response.status, error);
  return data;
}
function datedAmount(account: Account, snapshot: Account, day: string) {
  if (snapshot.id !== account.id || snapshot.type !== account.type || snapshot.currency.code !== account.currency.code ||
      snapshot.currentBalance === null || !snapshot.currentBalanceDate || calendarDay(snapshot.currentBalanceDate) !== day) throw incomplete();
  return snapshot.currentBalance;
}

/** Bounded, read-only statement data. Never returns partial lists as complete.
 * No statement data is a write authorization or an atomic backend snapshot. */
export async function loadReconciliationStatement(accountId: string, requested: CalendarRange, today: string, signal?: AbortSignal, client = createFireflyClient()): Promise<StatementData> {
  if (!validId(accountId)) throw new Error("Choose a valid asset account.");
  const range = { ...exactReportRange(requested, today) };
  const queryRange = accountActivityQueryPeriod(range)!;
  const openingDay = shiftDay(range.start, -1);
  async function accountAt(day?: string) {
    signal?.throwIfAborted();
    const r = await client.GET("/v1/accounts/{id}", { params: { path: { id: accountId }, ...(day ? { query: { date: day } } : {}) }, signal });
    signal?.throwIfAborted();
    return mapSingle(checked(r.data, r.error, r.response), mapAccount);
  }
  const account = await accountAt();
  if (account.id !== accountId || account.type !== "asset" || account.active !== true || !account.currency.code || !/^[A-Z]{3}$/.test(account.currency.code)) throw new Error("Choose an active asset account with a supported currency.");
  const openingAmount = datedAmount(account, await accountAt(openingDay), openingDay);
  const groups = await requireCompleteTransactionPages(async (page, pageSignal) => {
    const r = await client.GET("/v1/accounts/{id}/transactions", { params: { path: { id: accountId }, query: { page, limit: 50, ...queryRange, type: "all" } }, signal: pageSignal });
    return mapPage(checked(r.data, r.error, r.response), mapTransaction);
  }, { signal, fetchGroup: async (id, detailSignal) => {
    const r = await client.GET("/v1/transactions/{id}", { params: { path: { id } }, signal: detailSignal });
    return mapSingle(checked(r.data, r.error, r.response), mapTransaction);
  } });
  // An account list may contain additional group siblings. Every returned group
  // must nevertheless have at least one journal in the actual requested scope.
  const selectedJournalIds: string[] = [];
  for (const group of groups) {
    if (!validId(group.id)) throw incomplete();
    let belongs = false;
    for (const split of group.splits) {
      if (!split.journalId || !validId(split.journalId)) throw incomplete();
      const day = calendarDay(split.date);
      if (!validDay(day) || !split.source.id || !split.destination.id) throw incomplete();
      if (split.source.id !== accountId && split.destination.id !== accountId) continue;
      if (day >= queryRange.start && day <= queryRange.end) belongs = true;
      if (day >= range.start && day <= range.end) selectedJournalIds.push(split.journalId);
    }
    if (!belongs) throw incomplete();
  }
  const closingAmount = datedAmount(account, await accountAt(range.end), range.end);
  const data: StatementData = {
    account, range, today,
    opening: { accountId, day: openingDay, currencyCode: account.currency.code, amount: openingAmount },
    activity: { complete: true, accountId, range, groups },
  };
  // A second, independent dated balance is a consistency control, not a proof
  // of atomicity or absence of offsetting omitted journals. Unsupported shapes
  // are left unavailable by the model instead of inventing a closing total.
  const all = reconciliationStatement({ ...data, selectedJournalIds, statementEndingBalance: closingAmount });
  if (all.status !== "unavailable" && compareDecimal(all.difference, "0") !== 0) throw incomplete();
  if (all.status === "unavailable" && all.reason !== "unsupported-journal") throw incomplete();
  signal?.throwIfAborted();
  return data;
}
