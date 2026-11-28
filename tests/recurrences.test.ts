import { describe, expect, it } from "vitest";
import { mapRecurrence } from "../lib/firefly/mappers/recurrences";
import { createRecurrenceBody, initialRecurrence, isSimple, nextOccurrence, updateRecurrenceBody, validMoment, validateRecurrence } from "../lib/firefly/recurrences-model";
import { demoRecurrences } from "../mocks/recurrence-fixtures";
import { demoOrigin } from "../mocks/handlers";
const today="2026-11-28",r=mapRecurrence(demoRecurrences[0]);
const form={...initialRecurrence("2026-11-29"),title:"Test savings",type:"transfer" as const,description:"Savings",amount:"123.45",sourceId:"1",destinationId:"2",currency:"USD",moment:"29"};
describe("T3.2 recurring transactions",()=>{
  it("maps decimal strings and server-generated occurrences",()=>{expect(r.transactions[0].amount).toBe("100.00");expect(nextOccurrence(r,today)).toBe("2026-12-01");expect(isSimple(r)).toBe(true);});
  it("does not create a date when no future date is reported or schedule is paused",()=>{expect(nextOccurrence({...r,active:false},today)).toBeNull();expect(nextOccurrence(r,"2028-01-01")).toBeNull();});
  it("validates each schedule moment",()=>{expect(validMoment("daily","")).toBe(true);expect(validMoment("weekly","7")).toBe(true);expect(validMoment("monthly","31")).toBe(true);expect(validMoment("ndom","2,3")).toBe(true);expect(validMoment("yearly","2026-11-29")).toBe(true);expect(validMoment("monthly","32")).toBe(false);expect(validMoment("ndom","6,1")).toBe(false);});
  it("creates a template, not a transaction, with exact string values",()=>{expect(createRecurrenceBody({...form,amount:"9007199254740993.12"},today)).toMatchObject({type:"transfer",repeat_until:null,active:false,repetitions:[{type:"monthly",moment:"29",skip:0,weekend:1}],transactions:[{amount:"9007199254740993.12",source_id:"1",destination_id:"2",currency_code:"USD"}]});});
  it("rejects zero amounts, invalid dates and identical accounts",()=>{expect(validateRecurrence({...form,amount:"0.00",firstDate:today,destinationId:"1"},today)).toMatchObject({amount:expect.any(String),firstDate:expect.any(String),destinationId:expect.any(String)});});
  it("includes original template ID and omits unchanged schedule on metadata update",()=>{const f={...initialRecurrence("2026-11-29",r),title:"Updated"};expect(updateRecurrenceBody(f,today,r)).toEqual({title:"Updated",notes:"Monthly savings transfer",active:true,apply_rules:true,transactions:[{id:"1"}]});});
  it("preserves all IDs on advanced updates and does not change their amounts or schedule",()=>{const advanced={...r,transactions:[r.transactions[0],{...r.transactions[0],id:"2"}]};expect(isSimple(advanced)).toBe(false);expect(updateRecurrenceBody({...initialRecurrence("2026-11-29",advanced),active:false},today,advanced)).toMatchObject({active:false,transactions:[{id:"1"},{id:"2"}]});});
  it("includes the repetition only when changed",()=>{const f={...initialRecurrence("2026-11-29",r),moment:"15",amount:"200.00"};expect(updateRecurrenceBody(f,today,r)).toMatchObject({repetitions:[{type:"monthly",moment:"15"}],transactions:[{id:"1",amount:"200.00"}]});});
  it("serves read-only paginated demo recurrences",async()=>{const response=await fetch(`${demoOrigin}/recurrences?page=1&limit=1`);expect(response.ok).toBe(true);const body=await response.json();expect(body.meta.pagination.total).toBe(1);expect(mapRecurrence(body.data[0]).title).toBe("Monthly savings");});
});
