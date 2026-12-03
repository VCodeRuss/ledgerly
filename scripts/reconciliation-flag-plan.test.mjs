import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
function compile(source) {
  const out = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true });
  assert.equal(out.diagnostics.length, 0);
  return `data:text/javascript;base64,${Buffer.from(out.outputText).toString('base64')}`;
}
const dates = compile(read('lib/firefly/calendar-date.ts'));
const { planReconciliationFlag: plan } = await import(compile(read('lib/firefly/reconciliation-flag-plan.ts').replace('"./calendar-date"', JSON.stringify(dates))));
// Synthetic fixture matching the observed raw M3.0/M3.1 detail field shape.
const fixture = () => ({
  "id": "31",
  "attributes": {
    "created_at": "2025-06-15T12:00:00+08:00",
    "updated_at": "2025-06-15T12:00:00+08:00",
    "user": "1",
    "user_group": "1",
    "group_title": "Synthetic split",
    "transactions": [
      {
        "user": "1",
        "transaction_journal_id": "11",
        "type": "transfer",
        "date": "2025-06-15T12:00:00+08:00",
        "order": 0,
        "object_has_currency_setting": true,
        "currency_id": "42",
        "currency_code": "PHP",
        "currency_name": "Philippine peso",
        "currency_symbol": "₱",
        "currency_decimal_places": 2,
        "foreign_currency_id": null,
        "foreign_currency_code": null,
        "foreign_currency_name": null,
        "foreign_currency_symbol": null,
        "foreign_currency_decimal_places": null,
        "primary_currency_id": "1",
        "primary_currency_code": "EUR",
        "primary_currency_name": "Euro",
        "primary_currency_symbol": "€",
        "primary_currency_decimal_places": 2,
        "amount": "60.000000000000",
        "pc_amount": null,
        "foreign_amount": null,
        "pc_foreign_amount": null,
        "source_balance_after": "-140.000000000000",
        "pc_source_balance_after": null,
        "destination_balance_after": "100.000000000000",
        "pc_destination_balance_after": null,
        "source_balance_dirty": false,
        "destination_balance_dirty": false,
        "description": "Synthetic journal 1",
        "source_id": "21",
        "source_name": "Synthetic source",
        "source_iban": null,
        "source_type": "Asset account",
        "destination_id": "22",
        "destination_name": "Synthetic destination",
        "destination_iban": null,
        "destination_type": "Asset account",
        "budget_id": null,
        "budget_name": null,
        "category_id": null,
        "category_name": null,
        "bill_id": null,
        "bill_name": null,
        "subscription_id": null,
        "subscription_name": null,
        "reconciled": false,
        "notes": "Synthetic note 1",
        "tags": [],
        "internal_reference": null,
        "external_id": null,
        "original_source": null,
        "recurrence_id": null,
        "recurrence_total": null,
        "recurrence_count": null,
        "external_url": null,
        "import_hash_v2": "1111111111111111111111111111111111111111111111111111111111111111",
        "sepa_cc": null,
        "sepa_ct_op": null,
        "sepa_ct_id": null,
        "sepa_db": null,
        "sepa_country": null,
        "sepa_ep": null,
        "sepa_ci": null,
        "sepa_batch_id": null,
        "interest_date": null,
        "book_date": null,
        "process_date": null,
        "due_date": null,
        "payment_date": null,
        "invoice_date": null,
        "longitude": null,
        "latitude": null,
        "zoom_level": null,
        "has_attachments": false
      },
      {
        "user": "1",
        "transaction_journal_id": "12",
        "type": "transfer",
        "date": "2025-06-15T12:00:00+08:00",
        "order": 1,
        "object_has_currency_setting": true,
        "currency_id": "42",
        "currency_code": "PHP",
        "currency_name": "Philippine peso",
        "currency_symbol": "₱",
        "currency_decimal_places": 2,
        "foreign_currency_id": null,
        "foreign_currency_code": null,
        "foreign_currency_name": null,
        "foreign_currency_symbol": null,
        "foreign_currency_decimal_places": null,
        "primary_currency_id": "1",
        "primary_currency_code": "EUR",
        "primary_currency_name": "Euro",
        "primary_currency_symbol": "€",
        "primary_currency_decimal_places": 2,
        "amount": "40.000000000000",
        "pc_amount": null,
        "foreign_amount": null,
        "pc_foreign_amount": null,
        "source_balance_after": "-40.000000000000",
        "pc_source_balance_after": null,
        "destination_balance_after": "40.000000000000",
        "pc_destination_balance_after": null,
        "source_balance_dirty": false,
        "destination_balance_dirty": false,
        "description": "Synthetic journal 2",
        "source_id": "21",
        "source_name": "Synthetic source",
        "source_iban": null,
        "source_type": "Asset account",
        "destination_id": "22",
        "destination_name": "Synthetic destination",
        "destination_iban": null,
        "destination_type": "Asset account",
        "budget_id": null,
        "budget_name": null,
        "category_id": null,
        "category_name": null,
        "bill_id": null,
        "bill_name": null,
        "subscription_id": null,
        "subscription_name": null,
        "reconciled": false,
        "notes": "Synthetic note 2",
        "tags": [],
        "internal_reference": null,
        "external_id": null,
        "original_source": null,
        "recurrence_id": null,
        "recurrence_total": null,
        "recurrence_count": null,
        "external_url": null,
        "import_hash_v2": "2222222222222222222222222222222222222222222222222222222222222222",
        "sepa_cc": null,
        "sepa_ct_op": null,
        "sepa_ct_id": null,
        "sepa_db": null,
        "sepa_country": null,
        "sepa_ep": null,
        "sepa_ci": null,
        "sepa_batch_id": null,
        "interest_date": null,
        "book_date": null,
        "process_date": null,
        "due_date": null,
        "payment_date": null,
        "invoice_date": null,
        "longitude": null,
        "latitude": null,
        "zoom_level": null,
        "has_attachments": false
      }
    ]
  }
});
const associations = () => ({ groupId:'31', goalEvents:{complete:true,ids:[]}, journalLinks:[{journalId:'11',complete:true,ids:[]},{journalId:'12',complete:true,ids:[]}] });
const attempt = (row = fixture(), selected = '11', evidence = associations()) => plan(row, structuredClone(row), selected, evidence);
const blocked = (result, reason) => { assert.deepEqual(result, {status:'blocked',reason}); };
const payloadKeys = ['transaction_journal_id','type','date','amount','description','order','currency_id','source_id','destination_id','notes','reconciled'];
test('full group candidate preserves all submitted fields, changes only selected flag, no rule/webhook execution', () => {
  const row=fixture(), original=structuredClone(row), result=attempt(row);
  assert.equal(result.status,'candidate');
  assert.equal(result.groupId,'31'); assert.equal(result.journalId,'11');
  assert.deepEqual(result.body,{group_title:row.attributes.group_title,apply_rules:false,fire_webhooks:false,transactions:row.attributes.transactions.map(s=>({...Object.fromEntries(payloadKeys.map(k=>[k,s[k]])),reconciled:s.transaction_journal_id==='11'}))});
  assert.deepEqual(row,original);
});
test('other journal can be selected independently as a candidate, never both',()=>{
  const result=attempt(fixture(),'12'); assert.equal(result.status,'candidate'); assert.deepEqual(result.body.transactions.map(s=>s.reconciled),[false,true]);
  for(const selected of ['','01','13',null,['11','12']]) blocked(attempt(fixture(),selected),'invalid-selection');
});
test('rejects null and empty title rather than normalize it',()=>{for(const title of [null,'','  ',' padded ']) {const x=fixture();x.attributes.group_title=title;blocked(attempt(x),'unsupported-group');}});
test('rejects single journal and more than two journals',()=>{for(const n of [0,1,3]) {const x=fixture(); x.attributes.transactions=n===3?[...x.attributes.transactions,structuredClone(x.attributes.transactions[0])]:x.attributes.transactions.slice(0,n);blocked(attempt(x),'unsupported-group');}});
test('rejects ambiguous identity, order or shared-party geometry',()=>{for(const [k,v] of [['transaction_journal_id','11'],['order',0],['source_id','23'],['destination_id','21'],['currency_id','43'],['date','2025-06-16T12:00:00+08:00'],['user','2']]) {const x=fixture(); x.attributes.transactions[1][k]=v;blocked(attempt(x),'unsupported-group');}});
test('rejects special, single deposit/withdrawal, nonasset and foreign-currency variants',()=>{for(const [k,v] of [['type','deposit'],['type','withdrawal'],['type','opening balance'],['type','reconciliation'],['source_type','Liabilities'],['currency_code','USD'],['foreign_amount','5.00'],['foreign_currency_id','12']]) {const x=fixture(); x.attributes.transactions[0][k]=v;blocked(attempt(x),'unsupported-group');}});
test('rejects already reconciled or unknown flags including sibling',()=>{for(const i of [0,1]) for(const flag of [true,null,undefined,'false']) {const x=fixture();x.attributes.transactions[i].reconciled=flag;blocked(attempt(x),'unsupported-group');}});
test('rejects metadata and associations beyond tested empty shape',()=>{for(const [k,v] of [['budget_id','2'],['category_name','Food'],['subscription_id','4'],['bill_id','4'],['tags',['tag']],['recurrence_id','2'],['has_attachments',true],['external_id','x'],['internal_reference','x'],['book_date','2025-06-15'],['longitude','1']]) {const x=fixture();x.attributes.transactions[1][k]=v;blocked(attempt(x),'unsupported-group');}});
test('rejects missing and unrecognized raw fields',()=>{for(const k of ['notes','tags','subscription_id','foreign_amount','import_hash_v2']) {const x=fixture();delete x.attributes.transactions[0][k];blocked(attempt(x),'unsupported-group');} const x=fixture();x.attributes.transactions[0].new_field='x';blocked(attempt(x),'unsupported-group');});
test('rejects invalid dates and exact money strings; preserves decimal precision',()=>{for(const v of ['0','-1','1e2','1.001','1,000','1.','1.0000000000001',100]) {const x=fixture();x.attributes.transactions[0].amount=v;blocked(attempt(x),'unsupported-group');}const x=fixture();x.attributes.transactions[0].amount='123456789012.340000000000';assert.equal(attempt(x).body.transactions[0].amount,x.attributes.transactions[0].amount);for(const v of ['2025-02-30T12:00:00+08:00','2025-06-15','2025-06-15T25:00:00+08:00']) {const y=fixture();for(const s of y.attributes.transactions)s.date=v;blocked(attempt(y),'unsupported-group');}});
test('rejects stale timestamp, metadata, balances, IDs and title',()=>{for(const mutate of [x=>x.attributes.updated_at='2025-06-16T12:00:00+08:00',x=>x.attributes.transactions[0].notes='Changed',x=>x.attributes.transactions[1].amount='41.00',x=>x.attributes.transactions[1].destination_balance_after='42.00',x=>x.id='32',x=>x.attributes.group_title='Changed']) {const x=fixture(),fresh=structuredClone(x);mutate(fresh);blocked(plan(x,fresh,'11',associations()),'stale-group');}});
test('property order is not a stale change; transaction order remains strict',()=>{const x=fixture();const reverseKeys=x=>Object.fromEntries(Object.entries(x).reverse());const fresh=reverseKeys(x);fresh.attributes=reverseKeys(fresh.attributes);fresh.attributes.transactions=fresh.attributes.transactions.map(reverseKeys);assert.equal(plan(x,fresh,'11',associations()).status,'candidate'); fresh.attributes.transactions.reverse();blocked(plan(x,fresh,'11',associations()),'unsupported-group');});
test('requires complete empty association reads for group and both journals',()=>{for(const mutate of [a=>a.groupId='32',a=>a.goalEvents.complete=false,a=>a.goalEvents.ids=['5'],a=>a.journalLinks.pop(),a=>a.journalLinks[0].complete=false,a=>a.journalLinks[0].ids=['8'],a=>a.journalLinks[1].journalId='11',a=>a.journalLinks[1].journalId='13']) {const a=associations();mutate(a);blocked(attempt(fixture(),'11',a),'unverified-associations');}});
test('no network, transport, storage or reconciliation panel integration',()=>{const src=read('lib/firefly/reconciliation-flag-plan.ts');assert.doesNotMatch(src,/\b(?:fetch|createFireflyClient|localStorage|sessionStorage)\b/);assert.doesNotMatch(read('components/features/accounts/reconciliation-preview.tsx'),/planReconciliationFlag/);assert.doesNotMatch(read('lib/firefly/proxy-input.ts'),/planReconciliationFlag/);});
