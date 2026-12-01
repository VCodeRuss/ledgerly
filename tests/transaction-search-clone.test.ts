import { describe, expect, it } from "vitest";
import fixtures from "../mocks/fixtures.json";
import { mapAccount, mapTransaction } from "../lib/firefly/mappers";
import { emptyFilters, filterError, searchQuery, transactionRows } from "../lib/firefly/transactions-model";
import { addSavedFilter, parseSavedFilters } from "../lib/firefly/saved-transaction-filters";
import { cloneForm, createBody } from "../lib/firefly/transaction-editor-model";
const accounts=fixtures.accounts.map(mapAccount);
const raw=fixtures.transactions[0];
const group=mapTransaction({...raw,attributes:{group_title:"Split",transactions:[{...raw.attributes.transactions[0],transaction_journal_id:"1001",description:"Coffee",amount:"12.34",notes:"violet",internal_reference:"REF A",external_id:"ID A"},{...raw.attributes.transactions[0],transaction_journal_id:"1002",description:"Dinner",amount:"15.00",notes:"amber",external_id:"ID B"}]}});
const original=structuredClone(group);
describe("M2.6 controlled search and cloning",()=>{
  it("uses reviewed operators and escapes quotes as literal values",()=>{
    expect(searchQuery({...emptyFilters,descriptionExact:'café "shop"',notes:'violet',internalReference:'REF A',externalId:'ID A'})).toBe('description_is:"café \\"shop\\"" notes_contains:"violet" internal_reference_is:"REF A" external_id_is:"ID A"');
    expect(filterError({...emptyFilters,notes:"x\ny"})).not.toBeNull();
    expect(filterError({...emptyFilters,min:"12.34",max:"12.34"})).toBeNull();
  });
  it("matches every condition on the same journal and keeps inclusive boundaries",()=>{
    expect(transactionRows([group],{...emptyFilters,notes:"violet",min:"12.34",max:"12.34"}).map(r=>r.split.journalId)).toEqual(["1001"]);
    expect(transactionRows([group],{...emptyFilters,notes:"amber",externalId:"ID A"})).toEqual([]);
    expect(transactionRows([group],{...emptyFilters,notes:"violet",min:"12.35"})).toEqual([]);
    expect(transactionRows([group],{...emptyFilters,descriptionExact:"coffee"}).map(r=>r.split.journalId)).toEqual(["1001"]);
  });
  it("merges partial groups by journal, retaining both entries without duplicates",()=>{
    const a={...group,splits:[group.splits[0]]},b={...group,splits:[group.splits[1]]};
    expect(transactionRows([a,b,a],emptyFilters).map(r=>r.split.journalId).sort()).toEqual(["1001","1002"]);
  });
  it("validates saved filter records and refuses duplicate names or corrupted bounds",()=>{
    const rows=addSavedFilter([]," Coffee ",{...emptyFilters,notes:"violet"});
    expect(parseSavedFilters(JSON.stringify(rows))).toEqual(rows);
    expect(()=>addSavedFilter(rows,"Coffee",emptyFilters)).toThrow();
    expect(parseSavedFilters(JSON.stringify([{name:"Bad",filters:{...emptyFilters,min:"4",max:"3"}}]))).toEqual([]);
    expect(parseSavedFilters("not JSON")).toEqual([]);
  });
  it("creates an independent draft with new dates, cleared associations and preserved split amounts",()=>{
    const draft=cloneForm(group,accounts,[],"2026-12-01");
    expect(draft.splits.map(s=>[s.amount,s.date,s.external_id,s.internal_reference,s.budgetId,s.subscriptionId])).toEqual([["12.34","2026-12-01","","","",""],["15.00","2026-12-01","","","",""]]);
    const body=createBody(draft,accounts);
    expect(body.error_if_duplicate_hash).toBe(true);
    expect(body.transactions.every(s=>!Object.hasOwn(s,"transaction_journal_id")&&!s.external_id&&!s.internal_reference&&!s.bill_id&&!s.piggy_bank_id&&s.reconciled===false)).toBe(true);
    draft.splits[0].tags.push("changed");expect(group).toEqual(original);
  });
  it("rejects protected groups, inactive assets and ambiguous counterparties",()=>{
    expect(()=>cloneForm({...group,splits:[{...group.splits[0],reconciled:true},group.splits[1]]},accounts,[])).toThrow();
    expect(()=>cloneForm(group,accounts.map(a=>a.id==="1"?{...a,active:false}:a),[])).toThrow();
    const peer=accounts.find(a=>a.id==="4")!;
    expect(()=>cloneForm(group,[...accounts,{...peer,id:"12345"}],[])).toThrow();
  });
});
