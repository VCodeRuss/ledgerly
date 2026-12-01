import { describe, expect, it } from "vitest";
import fixtures from "../mocks/fixtures.json";
import { mapAccount } from "../lib/firefly/mappers";
import { blankSplit, createBody, formFromGroup, previewGroup, updateBody, type EditorForm } from "../lib/firefly/transaction-editor-model";
const base=fixtures.accounts.map(mapAccount).find(a=>a.type==="asset")!;
const asset={...base,currency:{code:"PHP",symbol:"₱",decimalPlaces:2}};
const accounts=[asset];
const currencies=[{id:"12",code:"USD",name:"US Dollar",symbol:"$",decimalPlaces:2,enabled:true,primary:false},{id:"42",code:"PHP",name:"Philippine Peso",symbol:"₱",decimalPlaces:2,enabled:true,primary:false}];
const draft:EditorForm={type:"withdrawal",title:"",splits:[{...blankSplit(asset.id,"2025-06-15"),description:"Foreign expense",amount:"112.00",counterparty:"Shop",foreignCode:"USD",foreignAmount:"2.00",notes:"Keep notes",internal_reference:"REF"}]};
const original=()=>{const g=previewGroup(draft,accounts,[],"990",undefined,currencies);return {...g,splits:[{...g.splits[0],journalId:"991"}]};};
describe("M2.1 original foreign amounts",()=>{
 it("creates expense and income with native and original amounts",()=>{for(const type of ["withdrawal","deposit"] as const){const b=createBody({...draft,type},accounts,currencies).transactions[0];expect(b).toMatchObject({type,amount:"112.00",currency_code:"PHP",foreign_currency_code:"USD",foreign_amount:"2.00"});}});
 it("uses current currency metadata for optimistic display",()=>{expect(original().splits[0].foreignCurrency).toEqual({code:"USD",symbol:"$",decimalPlaces:2});});
 it("does not rewrite unchanged pairs on unrelated edits",()=>{const g=original(),v=formFromGroup(g);v.splits[0].description="Renamed";expect(updateBody(v,accounts,g,currencies).transactions).toEqual([{transaction_journal_id:"991",description:"Renamed"}]);});
 it("sends both foreign fields only when added or edited",()=>{const g=original(),v=formFromGroup(g);v.splits[0].foreignAmount="3.00";expect(updateBody(v,accounts,g,currencies).transactions).toEqual([{transaction_journal_id:"991",foreign_amount:"3.00",foreign_currency_code:"USD"}]);});
 it("preserves pair and metadata on native amount edits",()=>{const g=original(),v=formFromGroup(g);v.splits[0].amount="120.00";expect(updateBody(v,accounts,g,currencies).transactions).toEqual([{transaction_journal_id:"991",amount:"120.00",currency_code:"PHP"}]);});
 it("adds a pair to an ordinary record and blocks removal once saved",()=>{const normal=previewGroup({...draft,splits:[{...draft.splits[0],foreignCode:"",foreignAmount:""}]},accounts,[],"990");const g={...normal,splits:[{...normal.splits[0],journalId:"991"}]};const v=formFromGroup(g);v.splits[0].foreignCode="USD";v.splits[0].foreignAmount="2.00";expect(updateBody(v,accounts,g,currencies).transactions?.[0]).toMatchObject({foreign_amount:"2.00",foreign_currency_code:"USD"});const stored=original(),clear=formFromGroup(stored);clear.splits[0].foreignCode="";clear.splits[0].foreignAmount="";expect(()=>updateBody(clear,accounts,stored,currencies)).toThrow(/Removing or changing/);});
 it("updates only the selected split",()=>{const base=original(),g={...base,title:"Split group",splits:[base.splits[0],{...base.splits[0],journalId:"992"}]};const v=formFromGroup(g);v.splits[1].foreignAmount="5.00";expect(updateBody(v,accounts,g,currencies).transactions).toEqual([{transaction_journal_id:"991"},{transaction_journal_id:"992",foreign_amount:"5.00",foreign_currency_code:"USD"}]);});
});
