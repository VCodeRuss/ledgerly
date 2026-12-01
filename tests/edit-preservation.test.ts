import { describe, expect, it } from "vitest";
import fixtures from "../mocks/fixtures.json";
import { demoRecurrences } from "../mocks/recurrence-fixtures";
import { mapAccount, mapTransaction } from "../lib/firefly/mappers";
import { mapRecurrence } from "../lib/firefly/mappers/recurrences";
import { mapSubscriptionDetail } from "../lib/firefly/mappers/subscriptions";
import { accountFormDefaults, prepareAccountEdit, updateAccountBody } from "../lib/firefly/accounts-model";
import { canEdit, formFromGroup, updateBody } from "../lib/firefly/transaction-editor-model";
import { metadataBody } from "../lib/firefly/transactions-model";
import { initialRecurrence, recurrenceEditSnapshot, updateRecurrenceBody, validateRecurrence } from "../lib/firefly/recurrences-model";
import { initialSubscription, subscriptionEditSnapshot, subscriptionUpdateBody } from "../lib/firefly/subscriptions-model";
import { mapRule, ruleBody } from "../lib/firefly/rules-model";
import { sameEditSnapshot, hasUniqueEditIds } from "../lib/firefly/edit-preservation";

// Compare the wire payload, where undefined is omitted but explicit null survives.
const wire = (v: unknown) => JSON.parse(JSON.stringify(v));
const accounts = fixtures.accounts.map(mapAccount);
const group = mapTransaction(fixtures.transactions[0]);
const editAccounts = accounts.some(a => a.id === group.splits[0].source.id) ? accounts : [...accounts, {...accounts.find(a => a.type === "asset")!, id: group.splits[0].source.id!}];
const recurrence = mapRecurrence(demoRecurrences[0]);
const bill = mapSubscriptionDetail({type:"bills",id:"11",attributes:{name:"Internet",amount_min:"65.00",amount_max:"80.00",currency_code:"USD",date:"2026-01-05T00:00:00+08:00",repeat_freq:"monthly",skip:0,active:true,notes:"Keep",end_date:"2027-01-05",extension_date:"2027-01-04"}});
const rule = mapRule({id:"9",type:"rules",attributes:{title:"Rule",description:"Keep",rule_group_id:"1",order:2,active:true,strict:true,stop_processing:true,trigger:"manual-activation",triggers:[{type:"description_contains",value:"A",active:true,prohibited:false,stop_processing:false,order:1}],actions:[{type:"delete_transaction",value:"",active:true,stop_processing:false,order:1}]}});
const today="2026-11-28", tomorrow="2026-11-29";

describe("P3 edit preservation", () => {
  it("rejects missing, malformed or duplicate nested IDs in both transaction writers", () => {
    for(const id of [null,"0","01","x", "101"]){
      const g={...group,title:"Two splits",splits:[{...group.splits[0],journalId:"101"},{...group.splits[0],journalId:id}]};
      expect(canEdit(g)).toBe(false);
      expect(()=>metadataBody(g,{kind:"tag",tag:"new"})).toThrow();
    }
    expect(hasUniqueEditIds(["101","102"])).toBe(true);
  });
  it("retains split IDs, omits unrelated fields, and serializes explicit notes clearing", () => {
    const g={...group,title:"Two splits",splits:[{...group.splits[0],journalId:"101",notes:"Keep"},{...group.splits[0],journalId:"102",notes:"Clear",tags:["keep"]}]};
    const v=formFromGroup(g);v.splits[1].notes="";
    expect(wire(updateBody(v,editAccounts,g)).transactions).toEqual([{transaction_journal_id:"101"},{transaction_journal_id:"102",notes:null}]);
  });
  it("retains required account flags without sending order, currency, role or opening balance on notes clear", () => {
    const a={...accounts.find(a=>a.type==="asset")!,active:true,includeNetWorth:false,notes:"Clear"};
    const {changes,errors}=prepareAccountEdit(a,{...accountFormDefaults(a),notes:""});
    expect(errors).toEqual({});
    expect(wire(updateAccountBody(a,changes))).toEqual({name:a.name,active:true,include_net_worth:false,notes:null});
  });
  it("retains bill timestamp, omits currency and unexposed dates, and allows explicit null notes",()=>{
    const body=wire(subscriptionUpdateBody({...initialSubscription(today,"USD",bill),notes:""},bill));
    expect(body).toMatchObject({name:bill.name,date:bill.date,notes:null});
    for(const key of ["currency_code","end_date","extension_date","object_group_id"])expect(body).not.toHaveProperty(key);
    expect(()=>subscriptionUpdateBody(initialSubscription(today,"USD",bill),{...bill,active:null})).toThrow();
  });
  it("detects changed subscription fields but ignores changing payment forecasts",()=>{
    expect(sameEditSnapshot(subscriptionEditSnapshot(bill),subscriptionEditSnapshot({...bill,expectedDates:[today],nextExpectedMatch:today}))).toBe(true);
    expect(sameEditSnapshot(subscriptionEditSnapshot(bill),subscriptionEditSnapshot({...bill,notes:"Changed"}))).toBe(false);
  });
  it("retains every advanced recurrence template ID and omits schedule on a title edit",()=>{
    const r={...recurrence,transactions:[recurrence.transactions[0],{...recurrence.transactions[0],id:"999"}]};
    const body=wire(updateRecurrenceBody({...initialRecurrence(tomorrow,r),title:"Renamed"},today,r));
    expect(body.transactions).toEqual(r.transactions.map(t=>({id:t.id})));
    expect(body).not.toHaveProperty("repetitions");expect(body).not.toHaveProperty("nr_of_repetitions");
    expect(()=>updateRecurrenceBody(initialRecurrence(tomorrow,r),today,{...r,transactions:[r.transactions[0],r.transactions[0]]})).toThrow();
    expect(()=>updateRecurrenceBody(initialRecurrence(tomorrow,r),today,{...r,applyRules:null})).toThrow();
  });
  it("rejects silent recurrence category clearing and detects schedule changes of equal length",()=>{
    const r={...recurrence,transactions:[{...recurrence.transactions[0],categoryId:"9"}]};
    expect(validateRecurrence({...initialRecurrence(tomorrow,r),categoryId:""},today,r).categoryId).toBeTruthy();
    expect(sameEditSnapshot(recurrenceEditSnapshot(r),recurrenceEditSnapshot({...r,latestDate:today,repetitions:r.repetitions.map(p=>({...p,occurrences:[today]}))}))).toBe(true);
    expect(sameEditSnapshot(recurrenceEditSnapshot(r),recurrenceEditSnapshot({...r,repetitions:r.repetitions.map(p=>({...p,moment:"17"}))}))).toBe(false);
  });
  it("retains required rule flags but does not rewrite unsupported logic, order or group",()=>{
    expect(wire(ruleBody(rule,{...rule,title:"Renamed"}))).toEqual({title:"Renamed",description:"Keep",active:true,stop_processing:true});
  });
});
