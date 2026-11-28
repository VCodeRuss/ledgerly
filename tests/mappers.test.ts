import { describe, expect, it } from "vitest";
import fixtures from "../mocks/fixtures.json";
import { mapAccount, mapBudget, mapBudgetLimit, mapCategory, mapCurrency, mapPage, mapSavingsGoal, mapSingle, mapSubscription, mapTag, mapTransaction } from "../lib/firefly/mappers";

describe("T1.1 Firefly response mappers", () => {
  it("maps every account without changing server balances", () => {
    expect(fixtures.accounts.map(mapAccount).map(a => a.currentBalance)).toEqual(fixtures.accounts.map(a => a.attributes.current_balance));
    expect(mapAccount(fixtures.accounts[0])).toMatchObject({ id: "1", name: "Checking", currency: { code: "USD", decimalPlaces: 2 } });
  });
  it("keeps primary and original balances distinct and rejects numeric balances", () => {
    const original = fixtures.accounts[0];
    const raw = { ...original, attributes: { ...original.attributes, current_balance: "9007199254740993.120000", primary_currency_code: "EUR", pc_current_balance: null } };
    expect(mapAccount(raw)).toMatchObject({ currentBalance: "9007199254740993.120000", primaryCurrentBalance: null, primaryCurrency: { code: "EUR" } });
    expect(() => mapAccount({ ...raw, attributes: { ...raw.attributes, current_balance: 123 } })).toThrow();
  });
  it("maps all fixture transaction groups without flattening splits", () => {
    const groups = fixtures.transactions.map(mapTransaction);
    expect(groups).toHaveLength(30);
    expect(groups[0].splits[0]).toMatchObject({ amount: "65.25", description: "Market groceries", currency: { code: "USD" } });
  });
  it("preserves a split group and modern subscription fields", () => {
    const raw = fixtures.transactions[0];
    const split = raw.attributes.transactions[0];
    const mapped = mapTransaction({ ...raw, attributes: { group_title: "Two splits", transactions: [split, { ...split, transaction_journal_id: "999", amount: "0.10", subscription_id: "8", subscription_name: "Music", pc_amount: null, primary_currency_code: "EUR" }] } });
    expect(mapped.title).toBe("Two splits");
    expect(mapped.splits).toHaveLength(2);
    expect(mapped.splits[1]).toMatchObject({ journalId: "999", amount: "0.10", primaryAmount: null, subscription: { id: "8", name: "Music" } });
  });
  it("maps budgets and preserves signed server spending without inventing missing totals", () => {
    expect(fixtures.budgets.map(mapBudget)).toHaveLength(3);
    expect(mapBudget(fixtures.budgets[0]).spent).toBeNull();
    const limits = Object.values(fixtures.limits).flat().map(mapBudgetLimit);
    expect(limits).toHaveLength(9);
    expect(limits[0]).toMatchObject({ amount: "400.00", spent: [{ amount: "-242.25", currency: { code: "USD" } }] });
  });
  it("maps subscription and savings-goal fixtures", () => {
    expect(fixtures.bills.map(mapSubscription)).toHaveLength(2);
    expect(mapSavingsGoal(fixtures["piggy-banks"][0])).toMatchObject({ targetAmount: "5000.00", currentAmount: "1500.00", leftToSave: null, accounts: [{ id: "2" }] });
  });
  it("maps currency metadata, categories and tags from small schema-shaped samples", () => {
    expect(mapCurrency({ id: "1", type: "currencies", attributes: { code: "PHP", name: "Philippine peso", symbol: "₱", decimal_places: 2, primary: true } })).toMatchObject({ code: "PHP", primary: true, decimalPlaces: 2 });
    expect(mapCategory({ id: "3", type: "categories", attributes: { name: "Food", color: "FF0000" } })).toMatchObject({ name: "Food", color: "FF0000", spent: null });
    expect(mapTag({ id: "3", type: "tags", attributes: { tag: "work" } }).name).toBe("work");
  });
  it("maps list pagination and single-resource envelopes", () => {
    const page = mapPage({ data: fixtures.accounts, meta: { pagination: { total: 6, count: 6, per_page: 50, current_page: 1, total_pages: 1 } } }, mapAccount);
    expect(page.pagination).toEqual({ total: 6, count: 6, perPage: 50, currentPage: 1, totalPages: 1 });
    expect(mapSingle({ data: fixtures.accounts[0] }, mapAccount)).toEqual(page.items[0]);
  });
  it("rejects malformed resource envelopes and empty split groups", () => {
    expect(() => mapAccount({ type: "wrong", id: "1", attributes: {} })).toThrow();
    expect(() => mapTransaction({ type: "transactions", id: "1", attributes: { transactions: [] } })).toThrow();
    expect(() => mapPage({ data: [] }, mapAccount)).toThrow();
  });
});
