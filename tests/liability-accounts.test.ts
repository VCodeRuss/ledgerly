import { describe, expect, it } from "vitest";
import fixtures from "../mocks/fixtures.json";
import { mapAccount, mapTransaction } from "../lib/firefly/mappers";
import { accountFormDefaults, accountFormSchema, createAccountBody, prepareAccountEdit, updateAccountBody } from "../lib/firefly/accounts-model";
import { actionsFor, eligibleLiabilityAsset, liabilityMovementBody, movementError, confirmsLiabilityMovement, type LiabilityAction, type LiabilityMovement } from "../lib/firefly/liability-movement";
import { canEdit, updateBody, formFromGroup } from "../lib/firefly/transaction-editor-model";
const asset=mapAccount(fixtures.accounts[0]);
function liability(direction: "credit"|"debit"="debit") {
  return mapAccount({type:"accounts",id:"90",attributes:{name:"Example loan",type:"loan",active:true,include_net_worth:false,currency_code:asset.currency.code,currency_decimal_places:asset.currency.decimalPlaces,liability_type:"loan",liability_direction:direction,interest:"2.5000",interest_period:"yearly",opening_balance:direction==="debit"?"-100.00":"100.00",opening_balance_date:"2025-01-01T12:00:00+08:00",current_balance:direction==="debit"?"-25.00":"25.00",debt_amount:"25.000000000000",notes:"Existing note"}});
}
const movement=(action:LiabilityAction):LiabilityMovement=>({action,assetId:asset.id,amount:"15.00",date:"2025-01-02",description:"Example payment"});
describe("Liability account field parity",()=>{
  it("keeps signed balances and native debt amounts separate",()=>{
    expect(liability()).toMatchObject({currentBalance:"-25.00",debtAmount:"25.000000000000",openingBalance:"-100.00",liabilityType:"loan",liabilityDirection:"debit"});
    expect(liability("credit")).toMatchObject({currentBalance:"25.00",debtAmount:"25.000000000000",liabilityDirection:"credit"});
  });
  it("creates positive opening magnitudes for either direction, including zero",()=>{
    const defaults={...accountFormDefaults(),type:"liability" as const,currency_code:"USD",name:"Example debt"};
    for(const liability_direction of ["debit","credit"] as const) for(const opening_balance of ["0","100.00"]){const v=accountFormSchema.parse({...defaults,liability_direction,opening_balance});expect(createAccountBody(v)).toMatchObject({liability_direction,opening_balance});}
    expect(accountFormSchema.safeParse({...defaults,opening_balance:"-100.00"}).success).toBe(false);
    expect(accountFormSchema.safeParse({...defaults,liability_direction:""}).success).toBe(false);
  });
  it("populates existing values and submits only changed liability metadata",()=>{
    const a=liability(),form=accountFormDefaults(a);
    expect(form).toMatchObject({liability_type:"loan",liability_direction:"debit",interest:"2.5000",interest_period:"yearly"});
    expect(prepareAccountEdit(a,form)).toEqual({changes:{},errors:{}});
    const edit=prepareAccountEdit(a,{...form,liability_type:"mortgage",interest:"3.7500",interest_period:"monthly"});
    expect(edit).toEqual({changes:{liability_type:"mortgage",interest:"3.7500",interest_period:"monthly"},errors:{}});
    expect(updateAccountBody(a,edit.changes)).toEqual({name:a.name,active:true,include_net_worth:false,liability_type:"mortgage",interest:"3.7500",interest_period:"monthly"});
  });
  it("does not modify opening details or direction, or invent missing metadata",()=>{
    const a=liability(),f=accountFormDefaults(a);
    expect(prepareAccountEdit(a,{...f,liability_direction:"credit"}).errors.liability_direction).toBeTruthy();
    expect(prepareAccountEdit(a,{...f,opening_balance:"125",opening_balance_date:"2025-01-03"}).changes).toEqual({});
    expect(prepareAccountEdit(a,{...f,interest:""}).errors.interest).toBeTruthy();
    const unknown={...a,liabilityType:null,liabilityDirection:null,interest:null,interestPeriod:null};
    expect(prepareAccountEdit(unknown,{...accountFormDefaults(unknown),name:"Renamed"})).toEqual({changes:{name:"Renamed"},errors:{}});
  });
});
describe("Guided liability movements",()=>{
  it("creates the four verified transaction directions by explicit IDs, not names",()=>{
    const cases=[ ["debit","borrow","deposit","90",asset.id], ["debit","repay","withdrawal",asset.id,"90"], ["credit","lend","withdrawal",asset.id,"90"], ["credit","receive","deposit","90",asset.id] ] as const;
    for(const [direction,action,type,source_id,destination_id] of cases){
      const body=liabilityMovementBody(liability(direction),asset,movement(action));
      expect(body).toMatchObject({apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,transactions:[{type,source_id,destination_id,amount:"15.00",currency_code:asset.currency.code}]});
      expect(body.transactions[0]).not.toHaveProperty("foreign_amount");
    }
  });
  it("rejects incompatible direction, archived or mismatched accounts, and invalid amounts",()=>{
    expect(actionsFor(liability())).toEqual(["borrow","repay"]);
    expect(actionsFor(liability("credit"))).toEqual(["lend","receive"]);
    expect(actionsFor({...liability(),active:false})).toEqual([]);
    expect(eligibleLiabilityAsset(liability(),{...asset,currency:{...asset.currency,code:"JPY"}})).toBe(false);
    expect(movementError(liability(),asset,movement("lend"))).toBeTruthy();
    expect(movementError(liability(),{...asset,active:false},movement("borrow"))).toBeTruthy();
    for(const amount of ["0","-1","1e2","0.001"]) expect(movementError(liability(),asset,{...movement("borrow"),amount})).toBeTruthy();
    expect(movementError(liability(),asset,{...movement("borrow"),date:"2025-02-30"})).toBeTruthy();
    expect(movementError(liability(),asset,{...movement("borrow"),assetId:"999"})).toBeTruthy();
  });
  it("confirms exact numeric round trips despite Firefly decimal padding",()=>{
    const body=liabilityMovementBody(liability(),asset,movement("borrow"));
    const expected=body.transactions[0];
    const saved=mapTransaction({type:"transactions",id:"991",attributes:{transactions:[{...expected,amount:"15.000000000000",source_type:"Loan",destination_type:"Asset account",transaction_journal_id:"991"}]}});
    expect(confirmsLiabilityMovement(saved,body)).toBe(true);
    expect(confirmsLiabilityMovement({...saved,splits:[{...saved.splits[0],amount:mapTransaction({type:"transactions",id:"991",attributes:{transactions:[{...expected,amount:"16.00"}]}}).splits[0].amount}]},body)).toBe(false);
    expect(canEdit(saved)).toBe(false);
    expect(canEdit({...saved,splits:[{...saved.splits[0],sourceType:null}]},[asset,liability()])).toBe(false);
    expect(()=>formFromGroup(saved)).toThrow();
  });
  it("blocks unsafe general-editor counterparty updates even when source type is absent",()=>{
    const regular=mapTransaction(fixtures.transactions[0]);
    const existing={...regular,splits:[{...regular.splits[0],source:{id:asset.id,name:asset.name},destination:{id:"90",name:"Example loan"},sourceType:null,destinationType:null}]};
    const form=formFromGroup(existing);
    expect(()=>updateBody(form,[asset,liability()],existing)).toThrow();
  });
});
