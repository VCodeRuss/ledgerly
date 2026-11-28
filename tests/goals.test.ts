import {describe,it,expect} from "vitest";
import {mapSavingsGoal} from "../lib/firefly/mappers";
import {allocationBody,createGoalBody,progress,projectedDate,editGoalBody,sameGoalState,sameGoalAllocations} from "../lib/firefly/goals-model";
const goal=mapSavingsGoal({id:"1",type:"piggy-banks",attributes:{name:"Emergency fund",currency_code:"USD",currency_decimal_places:2,target_amount:"100.00",current_amount:"30.00",left_to_save:"70.00",start_date:"2026-11-01",target_date:"2027-01-01",accounts:[{account_id:"1",name:"Checking",current_amount:"20.00"},{account_id:"2",name:"Savings",current_amount:"10.00"}]}});
const form={name:"Test",target:"100.00",accountId:"2",currency:"USD",start:"2026-11-28",deadline:"2027-01-01",notes:""};
const usd={id:"2",code:"USD"};
describe("savings goal presentation and native API payloads",()=>{
  it("creates a zero-allocation goal with actual backend field names",()=>expect(createGoalBody(form,2,usd)).toEqual({name:"Test",target_amount:"100.00",start_date:"2026-11-28",target_date:"2027-01-01",notes:"",transaction_currency_code:"USD",transaction_currency_id:"2",accounts:[{account_id:"2",current_amount:"0"}]}));
  it("rejects invalid targets and dates",()=>{expect(()=>createGoalBody({...form,target:"0"},2,usd)).toThrow();expect(()=>createGoalBody({...form,target:"1.001"},2,usd)).toThrow();expect(()=>createGoalBody({...form,deadline:"2026-02-30"},2,usd)).toThrow();});
  it("rejects a currency ID belonging to a different currency code",()=>expect(()=>createGoalBody(form,2,{id:"1",code:"EUR"})).toThrow());
  it("rejects missing or zero currency IDs",()=>{expect(()=>createGoalBody(form,2,{id:"0",code:"USD"})).toThrow();expect(()=>createGoalBody(form,2,{id:"",code:"USD"})).toThrow();});
  it("preserves all account IDs and amounts except the selected allocation",()=>expect(allocationBody(goal,"2","add","0.10")).toEqual({accounts:[{account_id:"1",current_amount:"20.00"},{account_id:"2",current_amount:"10.1"}]}));
  it("permits removing the entire allocation",()=>expect(allocationBody(goal,"2","remove","10.00").accounts[1].current_amount).toBe("0"));
  it("rejects over-removal and excess target additions",()=>{expect(()=>allocationBody(goal,"2","remove","10.01")).toThrow();expect(()=>allocationBody(goal,"2","add","70.01")).toThrow();});
  it("rejects unknown accounts and incomplete allocation data",()=>{expect(()=>allocationBody(goal,"3","add","1")).toThrow();expect(()=>allocationBody({...goal,accounts:null},"2","add","1")).toThrow();});
  it("calculates progress with decimal arithmetic",()=>{expect(progress(goal)).toBe("30.0");expect(progress({...goal,targetAmount:null})).toBeNull();});
  it("projects completion from net allocation and elapsed days",()=>expect(projectedDate(goal,"2026-11-10")).toBe("2026-12-01"));
  it("does not project from zero elapsed days or missing target",()=>{expect(projectedDate(goal,"2026-11-01")).toBeNull();expect(projectedDate({...goal,targetAmount:null},"2026-11-10")).toBeNull();});
});


describe("savings goal management",()=>{
  const metadata={name:"Renamed",target:"150.00",deadline:"2027-02-01"};
  it("edits metadata without sending currency or accounts",()=>expect(editGoalBody(goal,metadata)).toEqual({name:"Renamed",target_amount:"150.00",target_date:"2027-02-01",start_date:"2026-11-01"}));
  it("rejects lowering the target below the existing allocation",()=>{expect(()=>editGoalBody(goal,{...metadata,target:"29.99"})).toThrow("Remove money first");expect(editGoalBody(goal,{...metadata,target:"30.00"}).target_amount).toBe("30.00");});
  it("supports clearing a target date",()=>expect(editGoalBody(goal,{...metadata,deadline:""})).toEqual({name:"Renamed",target_amount:"150.00",target_date:null}));
  it("omits unchanged date fields",()=>expect(editGoalBody(goal,{...metadata,deadline:"2027-01-01"})).toEqual({name:"Renamed",target_amount:"150.00"}));
  it("rejects invalid dates, names and precision",()=>{expect(()=>editGoalBody(goal,{...metadata,deadline:"2026-11-01"})).toThrow();expect(()=>editGoalBody(goal,{...metadata,name:" "})).toThrow();expect(()=>editGoalBody(goal,{...metadata,target:"150.001"})).toThrow();});
  it("detects changed goal metadata or linked allocations",()=>{expect(sameGoalState(goal,goal)).toBe(true);expect(sameGoalState(goal,{...goal,name:"Changed"})).toBe(false);expect(sameGoalAllocations(goal,{...goal,accounts:goal.accounts?.slice(1)??null})).toBe(false);});
});
