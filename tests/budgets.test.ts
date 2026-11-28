import { describe, expect, it } from "vitest";
import fixtures from "../mocks/fixtures.json";
import { mapAccount, mapBudgetLimit, mapTransaction } from "../lib/firefly/mappers";
import { budgetBody, budgetProgress, limitBody, monthRange, overlaps, paceDays } from "../lib/firefly/budgets-model";
import { blankSplit, createBody, formFromGroup, updateBody, type EditorForm } from "../lib/firefly/transaction-editor-model";
const sample = fixtures.limits["1"][2];
const limit = mapBudgetLimit(sample);
function spending(sum: string, code="USD") { return mapBudgetLimit({...sample,attributes:{...sample.attributes,spent:[{currency_code:code,sum}]}}); }
const form = { amount:"100.00", currencyCode:"USD", start:"2026-11-01",end:"2026-11-30",notes:"test" };
describe("T2.2 budgets",()=>{
  it("selects inclusive months including leap years and overlapping limits",()=>{expect(monthRange("2024-02")).toEqual({start:"2024-02-01",end:"2024-02-29"});expect(overlaps(limit,monthRange("2026-11"))).toBe(true);expect(overlaps(limit,monthRange("2026-12"))).toBe(false);});
  it("uses inclusive elapsed days with future and past bounds",()=>{expect(paceDays(limit,"2026-11-15")).toMatchObject({days:30,elapsed:15,phase:"current"});expect(paceDays(limit,"2026-10-31")).toMatchObject({elapsed:0,phase:"future"});expect(paceDays(limit,"2026-12-01")).toMatchObject({elapsed:30,phase:"past"});});
  it("displays exact server spending and remaining",()=>{expect(budgetProgress(limit,"2026-11-15")).toMatchObject({spent:"242.25",remaining:"157.75",fillPercent:"60.56",pacePercent:"50.00",status:"Over pace"});});
  it("distinguishes on track, over pace and over budget",()=>{expect(budgetProgress(spending("-100"),"2026-11-15").status).toBe("On track");expect(budgetProgress(spending("-250"),"2026-11-15").status).toBe("Over pace");expect(budgetProgress(spending("-450"),"2026-11-15")).toMatchObject({status:"Over budget",remaining:"-50",fillPercent:"100.00"});});
  it("does not convert foreign currency or missing spending into zero",()=>{expect(budgetProgress(spending("-100","EUR"),"2026-11-15")).toMatchObject({status:"Unavailable",remaining:null});expect(budgetProgress({...limit,spent:null},"2026-11-15").spent).toBeNull();});
  it("treats an empty server spending list as zero and handles future periods",()=>{expect(budgetProgress({...limit,spent:[]},"2026-10-31")).toMatchObject({status:"Upcoming",spent:"0",remaining:"400"});});
  it("validates budget and limit payloads without rounding",()=>{expect(budgetBody("  Dining  ",true)).toEqual({name:"Dining",active:true,fire_webhooks:true});expect(()=>budgetBody(" ",true)).toThrow();expect(limitBody(form)).toMatchObject({amount:"100.00",currency_code:"USD",notes:"test"});for(const amount of ["0","-1","1e3","1,000"]){expect(()=>limitBody({...form,amount})).toThrow();}expect(()=>limitBody({...form,end:"2026-11-01"})).toThrow();});
  it("assigns a budget only on expense creation",()=>{const accounts=fixtures.accounts.map(mapAccount),asset=accounts.find(a=>a.type==="asset")!;const v:EditorForm={type:"withdrawal",title:"",splits:[{...blankSplit(asset.id,"2026-11-28"),amount:"20.00",description:"Test",counterparty:"Test store",budgetId:"1"}]};expect(createBody(v,accounts).transactions[0].budget_id).toBe("1");expect(createBody({...v,type:"deposit"},accounts).transactions[0].budget_id).toBeUndefined();});
  it("preserves existing budget assignments and sends explicit edits",()=>{const accounts=fixtures.accounts.map(mapAccount),g=mapTransaction(fixtures.transactions.find(t=>t.attributes.transactions[0].type==="withdrawal")!);const v=formFromGroup(g);expect(updateBody(v,accounts,g).transactions?.[0].budget_id).toBeUndefined();v.splits[0].budgetId=g.splits[0].budget.id==="99"?"98":"99";expect(updateBody(v,accounts,g).transactions?.[0].budget_id).toBe(v.splits[0].budgetId);});
});
