import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadReconciliationStatement } from "../lib/firefly/reconciliation-api";
import { reconciliationStatement } from "../lib/firefly/reconciliation-model";
import { validProxyQuery, validatedProxyBody } from "../lib/firefly/proxy-input";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../lib/firefly/client", () => ({ createFireflyClient: () => ({ GET: get }) }));
const range = { start: "2025-06-01", end: "2025-06-30" };
const today = "2026-12-02";
const account = (day?: string, amount = "0", extra = {}) => ({ type: "accounts", id: "1", attributes: { name: "Statement fixture", type: "asset", active: true, currency_code: "PHP", current_balance: amount, current_balance_date: day ? `${day}T23:59:59+08:00` : null, ...extra } });
const journal = (id = "20", amount = "100", extra = {}) => ({ transaction_journal_id: id, type: "deposit", date: "2025-06-15T12:00:00+08:00", description: "Synthetic deposit", amount, source_id: "2", destination_id: "1", currency_code: "PHP", reconciled: false, ...extra });
const group = (id = "10", journals = [journal()]) => ({ type: "transactions", id, attributes: { group_title: "Synthetic group", transactions: journals } });
const response = (data: unknown, status = 200) => ({ data: status === 200 ? data : undefined, error: status === 200 ? undefined : { message: "Fixture failure" }, response: new Response(null, { status }) });
const page = (data = [group()], n = 1, total = 1, count = total, per = 50) => response({ data, meta: { pagination: { total, count, per_page: per, current_page: n, total_pages: Math.ceil(total / per) } } });
function standard(activity = page(), closing = "100") {
  get.mockResolvedValueOnce(response({ data: account() })).mockResolvedValueOnce(response({ data: account("2025-05-31") })).mockResolvedValueOnce(activity).mockResolvedValueOnce(response({ data: account(range.end, closing) }));
}
const load = () => loadReconciliationStatement("1", range, today);
beforeEach(() => get.mockReset());
describe("M3.1 read-only statement API", () => {
  it("reads exact previous-day and closing balances and explicit complete account activity", async () => {
    standard(); const data = await load();
    expect(data.opening).toMatchObject({ accountId: "1", day: "2025-05-31", amount: "0", currencyCode: "PHP" });
    expect(data.activity.complete).toBe(true);
    expect(reconciliationStatement({ ...data, statementEndingBalance: "110", selectedJournalIds: ["20"] })).toMatchObject({ status: "difference", difference: "-10" });
    expect(get.mock.calls.map(([path]) => path)).toEqual(["/v1/accounts/{id}", "/v1/accounts/{id}", "/v1/accounts/{id}/transactions", "/v1/accounts/{id}"]);
    expect(get.mock.calls[1][1].params.query).toEqual({ date: "2025-05-31" });
    expect(get.mock.calls[2][1].params.query).toEqual({ ...range, type: "all", page: 1, limit: 50 });
    expect(get.mock.calls[3][1].params.query).toEqual({ date: range.end });
  });
  it("reads and verifies disjoint split fragments using authoritative group detail", async () => {
    const a = journal("20", "60"), b = journal("21", "40");
    get.mockResolvedValueOnce(response({ data: account() })).mockResolvedValueOnce(response({ data: account("2025-05-31") }))
      .mockResolvedValueOnce(page([group("10", [a])], 1, 2, 1, 1)).mockResolvedValueOnce(page([group("10", [b])], 2, 2, 1, 1))
      .mockResolvedValueOnce(response({ data: group("10", [a,b]) })).mockResolvedValueOnce(response({ data: account(range.end,"100") }));
    const data = await load();
    expect(data.activity.groups[0].splits.map(j => j.journalId)).toEqual(["20","21"]);
    expect(get.mock.calls[4][0]).toBe("/v1/transactions/{id}");
    expect(reconciliationStatement({ ...data, statementEndingBalance: "100", selectedJournalIds: ["20"] })).toMatchObject({ difference: "-40" });
  });
  it("rejects a missing page rather than displaying partial totals", async () => {
    get.mockResolvedValueOnce(response({ data: account() })).mockResolvedValueOnce(response({ data: account("2025-05-31") }))
      .mockResolvedValueOnce(page([group()],1,2,1,1)).mockResolvedValueOnce(response(undefined,503));
    await expect(load()).rejects.toMatchObject({ status: 503 }); expect(get).toHaveBeenCalledTimes(4);
  });
  it("rejects duplicated journal membership", async () => {
    standard(page([group("10"),group("11")],1,2,2)); await expect(load()).rejects.toThrow();
  });
  it("rejects group-count metadata that would hide a split journal", async () => {
    standard(page([group("10", [journal(),journal("21")])],1,1,1)); await expect(load()).rejects.toThrow();
  });
  it("rejects wrong dated opening evidence", async () => {
    get.mockResolvedValueOnce(response({ data: account() })).mockResolvedValueOnce(response({ data: account("2025-06-01") }));
    await expect(load()).rejects.toThrow(); expect(get).toHaveBeenCalledTimes(2);
  });
  it("rejects wrong dated currency or type", async () => {
    get.mockResolvedValueOnce(response({ data: account() })).mockResolvedValueOnce(response({ data: account("2025-05-31", "0", { currency_code: "USD" }) }));
    await expect(load()).rejects.toThrow();
  });
  it("rejects nonmatching closing balance for ordinary supported journals", async () => {
    standard(page(), "101"); await expect(load()).rejects.toThrow(/dated balances/);
  });
  it("preserves unsupported in-scope special journals for an unavailable model result", async () => {
    standard(page([group("10",[journal("20","100",{type:"reconciliation"})])]));
    const data = await load(); expect(reconciliationStatement({ ...data, statementEndingBalance:"100", selectedJournalIds: [] })).toMatchObject({status:"unavailable",reason:"unsupported-journal"});
  });
  it("rejects an unrelated returned group", async () => {
    standard(page([group("10",[journal("20","100",{destination_id:"3"})])])); await expect(load()).rejects.toThrow();
  });
  it("widens single-day API query but keeps original day for calculation", async () => {
    const day = "2025-06-15";
    get.mockResolvedValueOnce(response({data:account()})).mockResolvedValueOnce(response({data:account("2025-06-14")}))
      .mockResolvedValueOnce(page([group("10", [journal(),journal("21","40",{date:"2025-06-16T00:00:00+08:00"})])],1,2,2)).mockResolvedValueOnce(response({data:account(day,"100")}));
    const data=await loadReconciliationStatement("1",{start:day,end:day},today);
    expect(get.mock.calls[2][1].params.query).toMatchObject({start:day,end:"2025-06-16"});
    expect(reconciliationStatement({...data,statementEndingBalance:"100",selectedJournalIds:["20"]})).toMatchObject({status:"exact",rows:[{journalId:"20"}]});
  });
  it("rejects mismatched authoritative detail membership", async () => {
    get.mockResolvedValueOnce(response({data:account()})).mockResolvedValueOnce(response({data:account("2025-05-31")}))
      .mockResolvedValueOnce(page([group("10",[journal("20","60")])],1,2,1,1)).mockResolvedValueOnce(page([group("10",[journal("21","40")])],2,2,1,1))
      .mockResolvedValueOnce(response({data:group("10",[journal("20","60"),journal("22","40")])}));
    await expect(load()).rejects.toThrow(); expect(get).toHaveBeenCalledTimes(5);
  });
  it("accepts a genuinely empty complete list with matching dated balances", async () => {
    standard(page([],1,0,0),"0"); const data=await load();
    expect(reconciliationStatement({...data,statementEndingBalance:"0",selectedJournalIds:[]})).toMatchObject({status:"exact",rows:[]});
  });
  it("rejects an archived asset before further reads", async () => {
    get.mockResolvedValueOnce(response({data:account(undefined,"0",{active:false})}));
    await expect(load()).rejects.toThrow(/active asset/); expect(get).toHaveBeenCalledTimes(1);
  });
  it("rejects an incorrect dated closing identity", async () => {
    get.mockResolvedValueOnce(response({data:account()})).mockResolvedValueOnce(response({data:account("2025-05-31")}))
      .mockResolvedValueOnce(page()).mockResolvedValueOnce(response({data:{...account(range.end,"100"),id:"9"}}));
    await expect(load()).rejects.toThrow();
  });
  it("rejects invalid inputs before making requests", async () => {
    await expect(loadReconciliationStatement("../1",range,today)).rejects.toThrow();
    await expect(loadReconciliationStatement("1",{start:range.end,end:range.start},today)).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
  });
  it("stops on cancellation without further requests", async () => {
    const controller = new AbortController(); controller.abort();
    await expect(loadReconciliationStatement("1",range,today,controller.signal)).rejects.toMatchObject({name:"AbortError"}); expect(get).not.toHaveBeenCalled();
  });
  it("allows only explicit all on the existing account activity GET and keeps reconciled PUT blocked", () => {
    const path = ["accounts","1","transactions"];
    const url = (query:string) => new URL(`http://ledgerly.invalid/?${query}`);
    expect(validProxyQuery(url("type=all&page=1&limit=50"),path,"GET")).toBe(true);
    for (const q of ["type=reconciliation","type=all&type=all","type[]=all","type=all&limit=51"]) expect(validProxyQuery(url(q),path,"GET")).toBe(false);
    expect(validProxyQuery(url("type=all"),["transactions"],"GET")).toBe(false);
    expect(validProxyQuery(url("type=all"),path,"PUT")).toBe(false);
    const body = new TextEncoder().encode(JSON.stringify({apply_rules:false,fire_webhooks:false,transactions:[{transaction_journal_id:"20",reconciled:true}]}));
    expect(validatedProxyBody(["transactions","10"],"PUT",body.buffer as ArrayBuffer).ok).toBe(false);
  });
});
