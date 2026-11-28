import { describe, expect, it } from "vitest";
import fixtures from "../mocks/fixtures.json";
import { demoOrigin } from "../mocks/handlers";
import { mapAccount, mapTransaction } from "../lib/firefly/mappers";
import { accountActivity, accountFormSchema, accountGroup, chartCoordinates, createAccountBody, groupAccounts, historyDays, updateAccountBody } from "../lib/firefly/accounts-model";
import { AccountApiError } from "../lib/firefly/accounts-api";
const defaults = { name: "Testing account", type: "asset", currency_code: "USD", account_role: "defaultAsset", monthly_payment_date: "", opening_balance: "10.01", opening_balance_date: "2026-11-27", liability_type: "loan", liability_direction: "debit", interest: "0", interest_period: "yearly", notes: "", include_net_worth: true };
describe("T1.2 account operations", () => {
  it("groups user-facing account types and excludes hidden accounting accounts", () => {
    expect(groupAccounts(fixtures.accounts.map(mapAccount)).map(g => g.items.length)).toEqual([3, 2, 1, 0]);
    expect(accountGroup("liabilities")).toBe("liability"); expect(accountGroup("initial-balance")).toBeNull();
  });
  it("creates a schema-shaped payload without converting decimal strings", () => {
    const v = accountFormSchema.parse(defaults);
    expect(createAccountBody(v)).toMatchObject({ name: "Testing account", type: "asset", currency_code: "USD", opening_balance: "10.01", account_role: "defaultAsset" });
    expect(accountFormSchema.safeParse({ ...defaults, opening_balance: "1e9" }).success).toBe(false);
    expect(createAccountBody(accountFormSchema.parse({ ...defaults, type: "expense" }))).not.toHaveProperty("opening_balance");
  });
  it("requires credit card payment dates and keeps liability fields", () => {
    expect(accountFormSchema.safeParse({ ...defaults, account_role: "ccAsset" }).success).toBe(false);
    expect(createAccountBody(accountFormSchema.parse({ ...defaults, type: "liability" }))).toMatchObject({ liability_type: "loan", liability_direction: "debit", interest: "0" });
  });
  it("archives without deleting or changing type, balance or currency", () => {
    const account = mapAccount(fixtures.accounts[0]);
    expect(updateAccountBody(account, { active: false })).toEqual({ name: account.name, active: false, include_net_worth: true });
  });
  it("preserves false net-worth settings and honors explicit changes", () => {
    const account = { ...mapAccount(fixtures.accounts[0]), includeNetWorth: false };
    expect(updateAccountBody(account, { active: false }).include_net_worth).toBe(false);
    expect(updateAccountBody(account, { include_net_worth: true }).include_net_worth).toBe(true);
    expect(updateAccountBody(account, { include_net_worth: false }).include_net_worth).toBe(false);
    expect(() => updateAccountBody({ ...account, includeNetWorth: null }, { active: false })).toThrow("net-worth setting is unavailable");
  });
  it("always supplies a boolean for account creation", () => {
    for (const type of ["asset", "liability", "expense", "revenue"] as const) {
      for (const include_net_worth of [true, false]) {
        const body = createAccountBody(accountFormSchema.parse({ ...defaults, type, include_net_worth }));
        expect(body.include_net_worth).toBe((type === "asset" || type === "liability") && include_net_worth);
      }
    }
  });
  it("shows only splits relevant to the account, with correct direction", () => {
    const group = mapTransaction(fixtures.transactions[0]);
    expect(accountActivity([group], "1")[0].value).toBe("-65.25");
    expect(accountActivity([group], "4")[0].value).toBe("65.25");
    expect(accountActivity([group], "2")).toEqual([]);
  });
  it("uses exact decimal chart labels and only converts normalized geometry", () => {
    const points = [{ date: "2026-11-20", value: "9007199254740993.12" }, { date: "2026-11-27", value: "9007199254740993.13" }];
    expect(chartCoordinates(points).map(p => p.coordinate)).toEqual([0, 1000]);
    expect(chartCoordinates(points).map(p => p.value)).toEqual(points.map(p => p.value));
    expect(historyDays("2026-11-27")).toEqual(["2026-10-30", "2026-11-06", "2026-11-13", "2026-11-20", "2026-11-27"]);
  });
  it("keeps Firefly field validation messages", () => {
    expect(new AccountApiError(422, { message: "Invalid", errors: { name: ["Already exists."] } }).fields).toEqual({ name: "Already exists." });
  });
  it("serves demo detail, activity, dated snapshots and currencies", async () => {
    const get = async (path: string) => { const response = await fetch(`${demoOrigin}/${path}`); expect(response.ok).toBe(true); return response.json(); };
    expect((await get("accounts/1")).data.id).toBe("1");
    expect((await get("accounts/1/transactions")).data.length).toBeGreaterThan(0);
    expect((await get("accounts?date=2026-11-27")).data[0].attributes.current_balance).toBe("8652.78");
    expect((await get("accounts?date=2000-01-01")).data[0].attributes.current_balance).toBeNull();
    expect((await get("currencies")).data[0].attributes.code).toBe("USD");
  });
});
