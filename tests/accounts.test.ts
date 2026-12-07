import { describe, expect, it } from "vitest";
import fixtures from "../mocks/fixtures.json";
import { demoOrigin } from "../mocks/handlers";
import { mapAccount, mapTransaction } from "../lib/firefly/mappers";
import { datedBalance, validBalanceDate, accountOrderOptions, accountStatusMatches, canOrderAccount, accountActivityQueryPeriod, activityInPeriod, validAccountPeriod, accountActivity, accountFormSchema, accountFormDefaults, prepareAccountEdit, accountGroup, chartCoordinates, createAccountBody, groupAccounts, historyDays, updateAccountBody } from "../lib/firefly/accounts-model";
import { decimalString } from "../lib/money/value";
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


describe("Asset account field parity", () => {
  function asset() {
    return mapAccount({ ...fixtures.accounts[0], attributes: { ...fixtures.accounts[0].attributes,
      account_role: "ccAsset", credit_card_type: "monthlyFull", monthly_payment_date: "2026-11-15T12:00:00+08:00",
      iban: "GB82WEST12345698765432", bic: "WESTGB2L", account_number: "0001234567", virtual_balance: "-2.50", notes: "Existing note", active: true, include_net_worth: false } });
  }
  it("reads metadata and preserves leading zeroes and exact decimal strings", () => {
    const a = asset();
    expect(a).toMatchObject({ accountNumber: "0001234567", iban: "GB82WEST12345698765432", bic: "WESTGB2L", virtualBalance: "-2.50", creditCardType: "monthlyFull" });
    expect(accountFormDefaults(a)).toMatchObject({ account_role: "ccAsset", monthly_payment_date: "2026-11-15", virtual_balance: "-2.50" });
  });
  it("creates optional metadata only for assets, never sends account order", () => {
    const form = accountFormSchema.parse({ ...defaults, active: false, iban: "GB82WEST12345698765432", bic: "WESTGB2L", account_number: "0001234567", virtual_balance: "-2.50" });
    const body = createAccountBody(form);
    expect(body).toMatchObject({ active: false, account_number: "0001234567", virtual_balance: "-2.50", iban: form.iban, bic: form.bic });
    expect(body).not.toHaveProperty("order");
    const liability = createAccountBody({ ...form, type: "liability" });
    for (const key of ["iban", "bic", "account_number", "virtual_balance", "account_role"]) expect(liability).not.toHaveProperty(key);
    expect(liability.active).toBe(true);
    expect(accountFormSchema.safeParse({ ...defaults, virtual_balance: "1e4" }).success).toBe(false);
    expect(accountFormSchema.safeParse({ ...defaults, account_role: "" }).success).toBe(false);
  });
  it("renames without sending unrelated metadata or rewriting opening balance", () => {
    const a = asset();
    expect(prepareAccountEdit(a, accountFormDefaults(a))).toEqual({ changes: {}, errors: {} });
    const edit = prepareAccountEdit(a, { ...accountFormDefaults(a), name: "New name" });
    expect(edit).toEqual({ changes: { name: "New name" }, errors: {} });
    expect(updateAccountBody(a, edit.changes)).toEqual({ name: "New name", active: true, include_net_worth: false });
  });
  it("clears only explicitly edited optional values using null", () => {
    const a = asset();
    const edit = prepareAccountEdit(a, { ...accountFormDefaults(a), iban: "", bic: "", account_number: "", notes: "" });
    expect(edit).toEqual({ changes: { iban: null, bic: null, account_number: null, notes: null }, errors: {} });
  });
  it("requires explicit zero to reset virtual balance and rejects invalid decimals", () => {
    const a = asset(), form = accountFormDefaults(a);
    for (const virtual_balance of ["", "1e4", "NaN"]) expect(prepareAccountEdit(a, { ...form, virtual_balance }).errors.virtual_balance).toBeTruthy();
    expect(prepareAccountEdit(a, { ...form, virtual_balance: "0" })).toEqual({ changes: { virtual_balance: "0" }, errors: {} });
    expect(prepareAccountEdit(a, { ...form, virtual_balance: "-12.345" }).changes.virtual_balance).toBe("-12.345");
  });
  it("changes the card role and date using the verified request shape", () => {
    const a = asset(), form = accountFormDefaults(a);
    expect(prepareAccountEdit(a, { ...form, monthly_payment_date: "2026-11-22" }).changes).toEqual({ account_role: "ccAsset", credit_card_type: "monthlyFull", monthly_payment_date: "2026-11-22T00:00:00" });
    expect(prepareAccountEdit(a, { ...form, account_role: "savingAsset" }).changes).toEqual({ account_role: "savingAsset" });
    const saving = { ...a, role: "savingAsset", monthlyPaymentDate: null, creditCardType: null };
    expect(prepareAccountEdit(saving, { ...accountFormDefaults(saving), account_role: "ccAsset" }).errors.monthly_payment_date).toBeTruthy();
  });
  it("does not invent missing status, role or net-worth information", () => {
    const a = { ...asset(), role: null, virtualBalance: null, monthlyPaymentDate: null };
    expect(prepareAccountEdit(a, { ...accountFormDefaults(a), name: "Rename" }).changes).toEqual({ name: "Rename" });
    expect(() => updateAccountBody({ ...a, active: null }, { name: "Rename" })).toThrow("status is unavailable");
  });
});


describe("M1.3 counterparty periods and search", () => {
  it("accepts real dates and inclusive single-day ranges, rejects invalid or reversed ranges", () => {
    expect(validAccountPeriod({start:"2024-02-29",end:"2024-02-29"})).toBe(true);
    for (const start of ["", "2025-02-29", "2025-13-01", "2025-02-30", "2026-01-01"]) expect(validAccountPeriod({start,end:"2025-12-31"})).toBe(false);
  });
  it("widens only single-day API requests without modifying the selected range", () => {
    for (const [day, next] of [["2025-01-02","2025-01-03"],["2024-02-29","2024-03-01"],["2025-12-31","2026-01-01"]]) {
      const period = {start:day,end:day};
      expect(accountActivityQueryPeriod(period)).toEqual({start:day,end:next});
      expect(period).toEqual({start:day,end:day});
    }
    const multi = {start:"2025-01-01",end:"2025-01-03"};
    expect(accountActivityQueryPeriod(multi)).toEqual(multi);
    expect(accountActivityQueryPeriod(undefined)).toBeUndefined();
    expect(accountActivityQueryPeriod({start:"9999-12-31",end:"9999-12-31"})).toEqual({start:"9999-12-30",end:"9999-12-31"});
  });
  it("filters individual group entries by their dates without changing decimal values", () => {
    const rows = [{date:"2025-01-01T12:00:00+08:00",value:"1.23"},{date:"2025-01-02T12:00:00+08:00",value:"9007199254740993.12"},{date:"2025-01-03",value:"2.34"}];
    expect(activityInPeriod(rows,{start:"2025-01-02",end:"2025-01-02"})).toEqual([rows[1]]);
    expect(activityInPeriod(rows)).toEqual(rows);
  });
  it("preserves account type and existing financial settings on counterparty metadata edits", () => {
    for(const type of ["expense","revenue"]){
      const a=mapAccount({...fixtures.accounts[0],attributes:{...fixtures.accounts[0].attributes,type,notes:"Existing note",include_net_worth:false}});
      const edit=prepareAccountEdit(a,{...accountFormDefaults(a),name:"Renamed",notes:"New note"});
      expect(edit).toEqual({changes:{name:"Renamed",notes:"New note"},errors:{}});
      expect(updateAccountBody(a,edit.changes)).toEqual({name:"Renamed",notes:"New note",active:a.active,include_net_worth:false});
    }
  });
  it("demo supports paginated name search and an empty dated activity result", async () => {
    const sample=fixtures.accounts[0];
    const result=await fetch(`${demoOrigin}/search/accounts?field=name&query=${encodeURIComponent(sample.attributes.name)}&page=1&limit=1`);
    expect(result.ok).toBe(true);expect((await result.json()).data[0].id).toBe(sample.id);
    const rejected=await fetch(`${demoOrigin}/accounts/${sample.id}/transactions?start=2000-01-01&end=2000-01-01`);
    expect(rejected.status).toBe(422);
    const activity=await fetch(`${demoOrigin}/accounts/${sample.id}/transactions?start=2000-01-01&end=2000-01-02`);
    expect(activity.ok).toBe(true);expect((await activity.json()).data).toEqual([]);
  });
});


describe("M1.4 native account order and status", () => {
  const sample = (id: string, order: number | null, type = "asset", active: boolean | null = true) => mapAccount({ ...fixtures.accounts[0], id, attributes: { ...fixtures.accounts[0].attributes, name: `Account ${id}`, type, active, order } });
  it("maps native zero and null positions and sorts only ordered account groups", () => {
    const rows = [sample("2",2),sample("1",0),sample("3",null),sample("4",1,"expense"),sample("5",0,"expense")];
    expect(groupAccounts(rows)[0].items.map(a=>a.id)).toEqual(["1","2","3"]);
    expect(groupAccounts(rows)[1].items.map(a=>a.id)).toEqual(["4","5"]);
    expect(rows.map(a=>a.id)).toEqual(["2","1","3","4","5"]);
  });
  it("drops the cash account from the grouped lists like Firefly III", () => {
    const cash=sample("6",0,"cash");
    expect(groupAccounts([sample("1",0),cash])[0].items.map(a=>a.id)).toEqual(["1"]);
    expect(groupAccounts([cash])[0].items).toEqual([]);
  });
  it("only offers native positions in active compatible accounts", () => {
    const a=sample("1",1), b=sample("2",0), c=sample("3",10,"asset",false), d=sample("4",2,"expense"), e=sample("5",null), f=sample("6",3,"cash");
    expect(accountOrderOptions(a,[a,b,c,d,e,f]).map(p=>p.value)).toEqual([0,1]);
    expect(canOrderAccount(c)).toBe(false); expect(canOrderAccount(d)).toBe(false); expect(canOrderAccount(e)).toBe(false); expect(canOrderAccount(f)).toBe(false);
    expect(accountOrderOptions(c,[a,b,c])).toEqual([]);
  });
  it("does not mislabel unknown status, and keeps order out of metadata writes", () => {
    const a=sample("1",1), b=sample("2",2,"asset",false), c=sample("3",null,"asset",null);
    expect([a,b,c].filter(a=>accountStatusMatches(a,true)).map(a=>a.id)).toEqual(["1"]);
    expect([a,b,c].filter(a=>accountStatusMatches(a,false)).map(a=>a.id)).toEqual(["2"]);
    expect(updateAccountBody(a,{notes:"New note"})).not.toHaveProperty("order");
  });
  it("honors native status filters in the demo API", async () => {
    for (const active of [true,false]) {
      const response=await fetch(`${demoOrigin}/accounts?active=${active}`); expect(response.ok).toBe(true);
      const {data}=await response.json(); expect(data.every((a:{attributes:{active:boolean}})=>a.attributes.active===active)).toBe(true);
    }
  });
});


describe("M1.5 historical balances", () => {
  it("validates historical calendar dates without timezone shifts or future estimates", () => {
    expect(validBalanceDate("2024-02-29", "2026-11-30")).toBe(true);
    expect(validBalanceDate("2025-02-29", "2026-11-30")).toBe(false);
    expect(validBalanceDate("2026-12-01", "2026-11-30")).toBe(false);
    expect(validBalanceDate("", "2026-11-30")).toBe(false);
  });
  it("keeps exact decimal strings and checks date, account and currency before displaying", () => {
    const a = mapAccount(fixtures.accounts[0]);
    const snapshot = {...a, currentBalanceDate: "2025-01-02T23:59:59+08:00", currentBalance: decimalString("9007199254740993.12")};
    expect(datedBalance(a,snapshot,"2025-01-02")).toBe("9007199254740993.12");
    expect(datedBalance(a,{...snapshot,currentBalance:decimalString("0")},"2025-01-02")).toBe("0");
    expect(datedBalance(a,{...snapshot,currentBalance:null},"2025-01-02")).toBeNull();
    expect(datedBalance(a,snapshot,"2025-01-01")).toBeNull();
    expect(datedBalance(a,{...snapshot,currentBalanceDate:null},"2025-01-02")).toBeNull();
    expect(datedBalance(a,{...snapshot,id:"different"},"2025-01-02")).toBeNull();
    expect(datedBalance(a,{...snapshot,currency:{...a.currency,code:"PHP"}},"2025-01-02")).toBeNull();
  });
  it("serves explicit dated detail snapshots without substituting today's balance", async () => {
    const response = await fetch(`${demoOrigin}/accounts/1?date=2026-11-20`);
    const snapshot = mapAccount((await response.json()).data);
    expect(snapshot.currentBalance).toBe("8718.03");
    expect(snapshot.currentBalanceDate).toBe("2026-11-20");
    const missing = await fetch(`${demoOrigin}/accounts/1?date=2000-01-01`);
    expect(mapAccount((await missing.json()).data).currentBalance).toBeNull();
  });
});
