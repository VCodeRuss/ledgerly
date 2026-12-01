import { describe, expect, it } from "vitest";
import fixtures from "../mocks/fixtures.json";
import { demoOrigin, makeStressRows } from "../mocks/handlers";
import { mapTransaction } from "../lib/firefly/mappers";
import { dailyTotals, displayRows, emptyFilters, filterError, metadataBody, rangeForPeriod, searchQuery, transactionRows } from "../lib/firefly/transactions-model";

const sample = mapTransaction(fixtures.transactions[0]);
describe("T1.3 transactions", () => {
  it("builds verified search operators and escapes literal text", () => {
    const q = searchQuery({...emptyFilters,search:'coffee "shop"',account:"4",category:"Dining",tag:"trip",type:"withdrawal",min:"0.10",max:"20.00",currency:"USD",start:"2026-11-01",end:"2026-11-30"});
    expect(q).toContain('description_contains:"coffee \\"shop\\""');
    expect(q).toContain('account_id:"4"'); expect(q).toContain('amount_more:0.10'); expect(q).toContain('date_after:2026-10-31'); expect(q).toContain('date_before:2026-12-01');
    expect(searchQuery({...emptyFilters,start:"2026-11-01"})).toBe("");
  });
  it("rejects nonexistent calendar dates and retains split dates across offsets", () => {
    expect(filterError({...emptyFilters,start:"2025-02-30"})).not.toBeNull();
    const group={...sample,splits:[
      "2025-12-30T23:59:59-05:00", "2025-12-31T00:00:00+08:00", "2025-12-31T23:59:59-05:00", "2026-01-01T00:00:00+08:00",
    ].map((date,i)=>({...sample.splits[0],date,journalId:String(i+1)}))};
    const filters={...emptyFilters,start:"2025-12-31",end:"2025-12-31",search:sample.splits[0].description};
    expect(transactionRows([group],filters).map(r=>r.split.journalId).sort()).toEqual(["2","3"]);
    expect(searchQuery(filters)).toContain("date_after:2025-12-30 date_before:2026-01-01");
  });
  it("validates amount bounds without floating point", () => {
    expect(filterError({...emptyFilters,min:"9007199254740993.12",max:"9007199254740993.13"})).toBeNull();
    expect(filterError({...emptyFilters,min:"5",max:"4"})).not.toBeNull();
    expect(filterError({...emptyFilters,min:"1e3"})).not.toBeNull();
  });
  it("groups by original transaction day and deduplicates pages", () => {
    const rows=transactionRows([sample,sample],emptyFilters); expect(rows).toHaveLength(1); expect(rows[0].day).toBe(sample.splits[0].date.slice(0,10));
    expect(displayRows(rows).map(r=>r.kind)).toEqual(["day","transaction"]);
    expect(transactionRows([sample],{...emptyFilters,start:"2026-12-01"})).toHaveLength(0);
  });
  it("keeps currencies separate and excludes transfers from presentation totals", () => {
    const other=mapTransaction({...fixtures.transactions[0],id:"other",attributes:{transactions:[{...fixtures.transactions[0].attributes.transactions[0],currency_code:"EUR",amount:"0.1"}]}});
    const transfer=mapTransaction({...fixtures.transactions[0],id:"transfer",attributes:{transactions:[{...fixtures.transactions[0].attributes.transactions[0],type:"transfer"}]}});
    const totals=dailyTotals(transactionRows([sample,other,transfer],emptyFilters));
    expect(totals.map(t=>[t.currency.code,t.outgoing]).sort()).toEqual([["EUR","0.1"],["USD","65.25"]]);
  });
  it("keeps all split journal IDs and merges tags without replacing existing tags", () => {
    const group={...sample,title:"Split test",splits:[{...sample.splits[0],journalId:"1",tags:["old"]},{...sample.splits[0],journalId:"2",tags:["new"]}]};
    expect(metadataBody(group,{kind:"tag",tag:"new"}).group_title).toBe("Split test");
    expect(metadataBody(group,{kind:"tag",tag:"new"}).transactions).toEqual([{transaction_journal_id:"1",tags:["old","new"]},{transaction_journal_id:"2",tags:["new"]}]);
    expect(metadataBody(group,{kind:"category",categoryId:"3",journalId:"2"}).transactions).toEqual([{transaction_journal_id:"1"},{transaction_journal_id:"2",category_id:"3"}]);
    expect(()=>metadataBody({...group,splits:[{...group.splits[0],journalId:null}]},{kind:"tag",tag:"new"})).toThrow();
  });
  it("handles 1,000 group rows with unique stable keys", () => {
    const groups=Array.from({length:1000},(_,i)=>({...sample,id:String(i)}));
    const rows=transactionRows(groups,emptyFilters); const shown=displayRows(rows);
    expect(rows).toHaveLength(1000); expect(shown).toHaveLength(1001); expect(new Set(shown.map(r=>r.key)).size).toBe(shown.length);
  });
  it("generates 1,000 distinct demo groups for a browser-only stress test", () => {
    const data = makeStressRows(); expect(data).toHaveLength(1000); expect(new Set(data.map(r=>r.id)).size).toBe(1000);
  });
  it("derives inclusive period bounds", () => {
    expect(rangeForPeriod("This month",new Date(2026,10,27))).toEqual({start:"2026-11-01",end:"2026-11-30"});
    expect(rangeForPeriod("Last 30 days",new Date(2026,10,27))).toEqual({start:"2026-10-29",end:"2026-11-27"});
  });
  it("serves searchable demo transactions and filter choices", async () => {
    const get=async(path:string)=>{const r=await fetch(`${demoOrigin}/${path}`);expect(r.ok).toBe(true);return r.json();};
    const results=await get(`search/transactions?query=${encodeURIComponent('description_contains:"Market groceries"')}&limit=1`);
    expect(results.data).toHaveLength(1); expect(results.data[0].attributes.transactions[0].description).toBe("Market groceries");
    expect((await get("categories")).data.length).toBeGreaterThan(0);
    expect(Array.isArray((await get("tags")).data)).toBe(true);
    expect((await get("transactions/30")).data.id).toBe("30");
  });
});
