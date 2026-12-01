import { describe, expect, it } from "vitest";
import { categoryReport, cashflowReport, netWorthReport, budgetReport, reportCoordinates, reportCsv, reportRange, validateRange } from "../lib/firefly/reports-model";
import { mapBudget, mapBudgetLimit } from "../lib/firefly/mappers";
import { mapCategoryInsight } from "../lib/firefly/mappers/dashboard";
import { demoTotal } from "../mocks/report-fixtures";
const range={start:"2026-11-01",end:"2026-11-28"};
const today=range.end;
const fixture=(name:string,code:string,value:string)=>({id:name,name,currency_code:code,difference:value});
describe("T2.4 reports",()=>{
  it("uses date presets through today",()=>{expect(reportRange("This month",new Date(2026,10,28,12))).toEqual(range);expect(reportRange("This year",new Date(2026,10,28,12)).start).toBe("2026-01-01");});
  it("rejects inverted, nonexistent and future dates",()=>{expect(()=>validateRange({start:"2026-02-30",end:today},today)).toThrow();expect(()=>validateRange({start:today,end:range.start},today)).toThrow();expect(()=>validateRange({...range,end:"2026-11-29"},today)).toThrow();expect(validateRange({start:today,end:today},today)).toEqual({start:today,end:today});});
  it("retains an exact single-day selection in report CSV",()=>{
    const selected=validateRange({start:"2025-12-31",end:"2025-12-31"},today);
    const csv=reportCsv(cashflowReport([{code:"USD",value:"12.34"}],[],"USD"),selected,"USD");
    expect(csv).toContain('"2025-12-31","2025-12-31","USD"');
    expect(csv).not.toContain("2026-01-01");
  });
  it("sorts spending and excludes other currencies",()=>{const r=categoryReport(mapCategoryInsight([fixture("Food","USD","-2.10"),fixture("Other","EUR","-500"),fixture("Bills","USD","-100")]),"USD");expect(r.rows.map(x=>[x.label,x.values[0]])).toEqual([["Bills","100"],["Food","2.1"]]);});
  it("retains the sign of net refunds",()=>{expect(categoryReport(mapCategoryInsight([fixture("Refund","USD","1.23")]),"USD").rows[0].values).toEqual(["-1.23"]);});
  it("compares server income and spending and treats absent direction as zero",()=>{expect(cashflowReport([{code:"USD",value:"50.00"}],[{code:"EUR",value:"-12"}],"USD").rows[0].values).toEqual(["50.00","0"]);expect(cashflowReport([],[],"USD").rows).toEqual([]);});
  it("keeps net worth gaps and precision in export",()=>{const r=netWorthReport([{date:range.start,value:"9007199254740993.12"},{date:today,value:null}]);expect(reportCsv(r,range,"USD")).toContain('"9007199254740993.12"');expect(r.rows[1].values).toEqual([null]);});
  it("normalizes only coordinates, retaining exact data and negative values",()=>{const r=netWorthReport([{date:range.start,value:"9007199254740993.12"},{date:today,value:"9007199254740993.13"}]);expect(reportCoordinates(r.rows,1,true).map(p=>p.v0)).toEqual([0,100]);expect(r.rows[0].values[0]).toBe("9007199254740993.12");const refund=categoryReport(mapCategoryInsight([fixture("Refund","USD","1")]),"USD");expect(reportCoordinates(refund.rows,1)[0].v0).toBe(-100);});
  it("reports budget limit periods and exact remaining amounts",()=>{const budget=mapBudget({type:"budgets",id:"1",attributes:{name:"Food",active:false}});const limit=mapBudgetLimit({type:"budget_limits",id:"1",attributes:{budget_id:"1",start:"2026-11-01",end:"2026-11-30",currency_code:"USD",amount:"100.00",spent:[{currency_code:"USD",sum:"-25.50"}]}});const r=budgetReport([{budget,limits:[limit]}],"USD",today);expect(r.rows[0]).toMatchObject({detail:"2026-11-01 – 2026-11-30",values:["100.00","25.5","74.5"],status:"On track"});expect(budgetReport([{budget,limits:[limit]}],"EUR",today).rows).toEqual([]);});
  it("quotes CSV names and neutralizes formulas without changing negative amounts",()=>{const data={series:["Spending"],rows:[{key:"1",label:'=HYPERLINK("url")',detail:"one,two",values:["-2.50"]}]};const csv=reportCsv(data,range,"USD");expect(csv).toContain(`"'=HYPERLINK(""url"")"`);expect(csv).toContain('"one,two"');expect(csv).toContain('"-2.50"');});
  it("provides fixture totals as decimal strings",()=>{const req=new Request("https://ledgerly.invalid/api/v1/insight/income/total?start=2026-11-01&end=2026-11-28");expect(demoTotal(req,"earned")[0]).toMatchObject({currency_code:"USD",difference:expect.any(String)});});
});
