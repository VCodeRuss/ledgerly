import { referenceFields, type TransactionReferences } from "../transaction-references";
import { decimalString, nullableDecimal } from "../../money/value";
import { array, fields, optionalArray, optionalBool, optionalInteger, optionalText, record, resource, text } from "./read";
export { mapPage, mapSingle } from "./read";

/** Currency metadata is absent in some demo responses. Never invent precision. */
interface CurrencyFields {
  currency_code?: unknown;
  currency_symbol?: unknown;
  currency_decimal_places?: unknown;
  primary_currency_code?: unknown;
  primary_currency_symbol?: unknown;
  primary_currency_decimal_places?: unknown;
}
function currency(a: CurrencyFields) {
  return { code: optionalText(a.currency_code), symbol: optionalText(a.currency_symbol), decimalPlaces: optionalInteger(a.currency_decimal_places) };
}
function primaryCurrency(a: CurrencyFields) {
  return { code: optionalText(a.primary_currency_code), symbol: optionalText(a.primary_currency_symbol), decimalPlaces: optionalInteger(a.primary_currency_decimal_places) };
}

export function mapAccount(raw: unknown) {
  const { id, attributes: a } = resource<"AccountRead">(raw, "accounts");
  return { id, name: text(a.name, "account name"), type: text(a.type, "account type"), role: optionalText(a.account_role),
    active: optionalBool(a.active), order: optionalInteger(a.order), includeNetWorth: optionalBool(a.include_net_worth), currency: currency(a), primaryCurrency: primaryCurrency(a),
    currentBalance: nullableDecimal(a.current_balance), currentBalanceDate: optionalText(a.current_balance_date), primaryCurrentBalance: nullableDecimal(a.pc_current_balance),
    openingBalance: nullableDecimal(a.opening_balance), openingBalanceDate: optionalText(a.opening_balance_date),
    liabilityType: optionalText(a.liability_type), liabilityDirection: optionalText(a.liability_direction),
    interest: a.interest === "" ? null : nullableDecimal(a.interest), interestPeriod: optionalText(a.interest_period), debtAmount: a.debt_amount === "" ? null : nullableDecimal(a.debt_amount),
    notes: optionalText(a.notes), iban: optionalText(a.iban), bic: optionalText(a.bic), accountNumber: optionalText(a.account_number),
    virtualBalance: nullableDecimal(a.virtual_balance), monthlyPaymentDate: optionalText(a.monthly_payment_date), creditCardType: optionalText(a.credit_card_type),
  };
}
export type Account = ReturnType<typeof mapAccount>;

export function mapTransactionSplit(raw: unknown) {
  const a = fields<"TransactionSplit">(raw);
  return { journalId: optionalText(a.transaction_journal_id), type: text(a.type, "transaction type"), date: text(a.date, "transaction date"),
    order: optionalInteger(a.order), description: text(a.description), amount: decimalString(a.amount), currency: currency(a),
    primaryCurrency: primaryCurrency(a), primaryAmount: nullableDecimal(a.pc_amount), foreignAmount: nullableDecimal(a.foreign_amount),
    foreignCurrency: { code: optionalText(a.foreign_currency_code), symbol: optionalText(a.foreign_currency_symbol), decimalPlaces: optionalInteger(a.foreign_currency_decimal_places) },
    sourceType: optionalText(a.source_type), destinationType: optionalText(a.destination_type),
    source: { id: optionalText(a.source_id), name: optionalText(a.source_name) },
    destination: { id: optionalText(a.destination_id), name: optionalText(a.destination_name) },
    category: { id: optionalText(a.category_id), name: optionalText(a.category_name) },
    budget: { id: optionalText(a.budget_id), name: optionalText(a.budget_name) },
    subscription: { id: optionalText(a.subscription_id ?? a.bill_id), name: optionalText(a.subscription_name ?? a.bill_name) },
    references: Object.fromEntries(referenceFields.map(key => [key, optionalText(a[key])])) as TransactionReferences,
    tags: optionalArray(a.tags, item => text(item)) ?? [], notes: optionalText(a.notes), reconciled: optionalBool(a.reconciled),
    sourceBalanceAfter: nullableDecimal(a.source_balance_after), destinationBalanceAfter: nullableDecimal(a.destination_balance_after),
  };
}
export type TransactionSplit = ReturnType<typeof mapTransactionSplit>;
export function mapTransaction(raw: unknown) {
  const { id, attributes: a } = resource<"TransactionRead">(raw, "transactions");
  const splits = array(a.transactions).map(mapTransactionSplit);
  if (!splits.length) throw new TypeError("Transaction group has no splits");
  return { id, title: optionalText(a.group_title), splits };
}
export type Transaction = ReturnType<typeof mapTransaction>;

function mapCurrencySum(raw: unknown) {
  const a = fields<"ArrayEntryWithCurrencyAndSum">(raw);
  return { currency: currency(a), amount: decimalString(a.sum) };
}
export function mapBudget(raw: unknown) {
  const { id, attributes: a } = resource<"BudgetRead">(raw, "budgets");
  return { id, name: text(a.name), active: optionalBool(a.active), autoBudgetType: optionalText(a.auto_budget_type),
    spent: optionalArray(a.spent, mapCurrencySum), primarySpent: optionalArray(a.pc_spent, mapCurrencySum) };
}
export type Budget = ReturnType<typeof mapBudget>;
export function mapBudgetLimit(raw: unknown) {
  const { id, attributes: a } = resource<"BudgetLimitRead">(raw, "budget_limits");
  return { id, budgetId: text(a.budget_id), start: text(a.start), end: text(a.end), currency: currency(a), primaryCurrency: primaryCurrency(a),
    amount: decimalString(a.amount), primaryAmount: nullableDecimal(a.pc_amount),
    spent: optionalArray(a.spent, mapCurrencySum), primarySpent: optionalArray(a.pc_spent, mapCurrencySum), notes: optionalText(a.notes) };
}
export type BudgetLimit = ReturnType<typeof mapBudgetLimit>;
export function mapSubscription(raw: unknown) {
  const { id, attributes: a } = resource<"BillRead">(raw, "bills");
  return { id, name: text(a.name), currency: currency(a), minimumAmount: decimalString(a.amount_min), maximumAmount: decimalString(a.amount_max),
    date: text(a.date), repeatFrequency: optionalText(a.repeat_freq), skip: optionalInteger(a.skip), active: optionalBool(a.active),
    nextExpectedMatch: optionalText(a.next_expected_match), notes: optionalText(a.notes) };
}
export type Subscription = ReturnType<typeof mapSubscription>;
export function mapSavingsGoal(raw: unknown) {
  // The v6.7.8 controller uses a hyphen; the OpenAPI example uses an underscore.
  const source = record(raw, "resource");
  const { id, attributes: a } = resource<"PiggyBankRead">(source, source.type === "piggy-banks" ? "piggy-banks" : "piggy_banks");
  return { id, name: text(a.name), currency: currency(a), primaryCurrency: primaryCurrency(a), targetAmount: nullableDecimal(a.target_amount),
    currentAmount: nullableDecimal(a.current_amount), leftToSave: nullableDecimal(a.left_to_save), savePerMonth: nullableDecimal(a.save_per_month),
    startDate: optionalText(a.start_date), targetDate: optionalText(a.target_date), active: optionalBool(a.active),
    accounts: optionalArray(a.accounts, rawAccount => { const account = fields<"PiggyBankAccountRead">(rawAccount); return {
      id: optionalText(account.account_id), name: optionalText(account.name), currentAmount: nullableDecimal(account.current_amount),
    }; }),
  };
}
export type SavingsGoal = ReturnType<typeof mapSavingsGoal>;
export function mapCurrency(raw: unknown) {
  const { id, attributes: a } = resource<"CurrencyRead">(raw, "currencies");
  return { id, code: text(a.code), name: text(a.name), symbol: text(a.symbol), decimalPlaces: optionalInteger(a.decimal_places), enabled: optionalBool(a.enabled), primary: optionalBool(a.primary) };
}
export type Currency = ReturnType<typeof mapCurrency>;
export function mapCategory(raw: unknown) {
  const { id, attributes: a } = resource<"CategoryRead">(raw, "categories");
  return { id, name: text(a.name), notes: optionalText(a.notes), color: optionalText(a.color),
    spent: optionalArray(a.spent, mapCurrencySum), earned: optionalArray(a.earned, mapCurrencySum) };
}
export type Category = ReturnType<typeof mapCategory>;
export function mapTag(raw: unknown) {
  const { id, attributes: a } = resource<"TagRead">(raw, "tags");
  return { id, name: text(a.tag), date: optionalText(a.date), description: optionalText(a.description) };
}
export type Tag = ReturnType<typeof mapTag>;
