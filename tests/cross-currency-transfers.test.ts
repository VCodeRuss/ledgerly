import { describe, expect, it } from "vitest";
import fixtures from "../mocks/fixtures.json";
import { mapAccount, mapTransaction } from "../lib/firefly/mappers";
import { blankSplit, createBody, formFromGroup, previewGroup, updateBody, type EditorForm } from "../lib/firefly/transaction-editor-model";
import { transferAmountError, transferAccountLeg, transferLegs } from "../lib/firefly/transfer-model";
import { accountActivity } from "../lib/firefly/accounts-model";
import { dailyTotals, transactionRows, emptyFilters } from "../lib/firefly/transactions-model";

const base=mapAccount(fixtures.accounts[0]);
const usd={...base,id:"9001",name:"USD test",currency:{code:"USD",symbol:"$",decimalPlaces:2}};
const php={...base,id:"9002",name:"PHP test",currency:{code:"PHP",symbol:"₱",decimalPlaces:2}};
const usd2={...usd,id:"9003",name:"USD second"};
const accounts=[usd,php,usd2];
const draft:EditorForm={type:"transfer",title:"",splits:[{...blankSplit(usd.id,"2026-11-28"),counterparty:php.id,description:"FX test",amount:"500.00",foreignAmount:"29000.00"}]};
const stored=mapTransaction({type:"transactions",id:"991",attributes:{group_title:null,transactions:[{transaction_journal_id:"992",type:"transfer",description:"FX test",date:"2026-11-28T12:00:00+08:00",source_id:usd.id,source_name:usd.name,destination_id:php.id,destination_name:php.name,amount:"500.000000000000",currency_code:"USD",currency_symbol:"$",currency_decimal_places:2,foreign_amount:"29000.000000000000",foreign_currency_code:"PHP",foreign_currency_symbol:"₱",foreign_currency_decimal_places:2,reconciled:false}]}});
const altered=(patch:Partial<EditorForm["splits"][number]>):EditorForm=>({...draft,splits:[{...draft.splits[0],...patch}]});

describe("T4A.2 cross-currency transfers",()=>{
  it("sends independent exact USD and PHP amounts",()=>expect(createBody(draft,accounts).transactions[0]).toMatchObject({type:"transfer",source_id:usd.id,destination_id:php.id,currency_code:"USD",amount:"500.00",foreign_currency_code:"PHP",foreign_amount:"29000.00"}));
  it("supports the reverse PHP to USD direction",()=>expect(createBody(altered({assetId:php.id,counterparty:usd.id,amount:"580.00",foreignAmount:"10.00"}),accounts).transactions[0]).toMatchObject({currency_code:"PHP",amount:"580.00",foreign_currency_code:"USD",foreign_amount:"10.00"}));
  it("rejects missing, zero, negative or malformed received amounts",()=>{for(const value of ["","0","-1","1e3","29,000"]){expect(()=>createBody(altered({foreignAmount:value}),accounts)).toThrow();}});
  it("checks meaningful decimal places without rounding",()=>{expect(transferAmountError("1.230000000000",2)).toBeNull();expect(transferAmountError("1.231",2)).not.toBeNull();expect(transferAmountError("0.00000001",8)).toBeNull();expect(transferAmountError("0.000000000001",12)).toBeNull();expect(transferAmountError("5",null)).not.toBeNull();expect(()=>createBody(altered({foreignAmount:"1.001"}),accounts)).toThrow();});
  it("preserves same-currency transfers and rejects stale hidden foreign amounts",()=>{const body=createBody(altered({counterparty:usd2.id,foreignAmount:""}),accounts).transactions[0];expect(body).not.toHaveProperty("foreign_amount");expect(body.amount).toBe("500.00");expect(()=>createBody(altered({counterparty:usd2.id}),accounts)).toThrow();});
  it("blocks a change to an existing currency pair and cross-currency split groups",()=>{const same=previewGroup(altered({counterparty:usd2.id,foreignAmount:""}),accounts,[],"900");expect(()=>updateBody(draft,accounts,{...same,splits:[{...same.splits[0],journalId:"901"}]})).toThrow();expect(()=>createBody({...draft,title:"FX splits",splits:[draft.splits[0],draft.splits[0]]},accounts)).toThrow();});
  it("loads both clean exact values and sends both on a financial edit",()=>{const form=formFromGroup(stored);expect(form.splits[0]).toMatchObject({amount:"500.00",foreignAmount:"29000.00"});form.splits[0].foreignAmount="28950.25";expect(updateBody(form,accounts,stored).transactions?.[0]).toMatchObject({transaction_journal_id:"992",amount:"500.00",currency_code:"USD",foreign_amount:"28950.25",foreign_currency_code:"PHP"});});
  it("keeps metadata-only edits free of monetary changes",()=>{const form=formFromGroup(stored);form.splits[0].description="New description";expect(updateBody(form,accounts,stored).transactions).toEqual([{transaction_journal_id:"992",description:"New description"}]);});
  it("shows both currencies in optimistic and server-returned transfers",()=>{const p=previewGroup(draft,accounts,[],"pending-fx");expect(transferLegs(p.splits[0])).toMatchObject({sent:{value:"500.00",currency:{code:"USD"}},received:{value:"29000.00",currency:{code:"PHP"}},hasForeign:true});expect(transferLegs(stored.splits[0]).received.currency.code).toBe("PHP");});
  it("uses native debit and credit amounts in account activity",()=>{expect(accountActivity([stored],usd.id,usd.currency)[0]).toMatchObject({value:"-500",currency:{code:"USD"}});expect(accountActivity([stored],php.id,php.currency)[0]).toMatchObject({value:"29000",currency:{code:"PHP"}});expect(transferAccountLeg(stored.splits[0],false,usd.currency).value).toBeNull();});
  it("does not invent missing or inconsistent received amounts",()=>{const s={...stored.splits[0],foreignAmount:null};expect(transferLegs(s).received.value).toBeNull();expect(transferAccountLeg(s,false,php.currency).value).toBeNull();});
  it("never includes transfers in displayed income and expense totals",()=>expect(dailyTotals(transactionRows([stored],emptyFilters))).toEqual([]));
});
