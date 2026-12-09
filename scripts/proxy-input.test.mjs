import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
const root=fileURLToPath(new URL('../',import.meta.url));
// Load the actual production TS modules. No substituted input policy or fetch implementation.
const modules=new Map();
function load(file){
  if(modules.has(file))return modules.get(file).exports;
  const result=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true},reportDiagnostics:true});
  assert.equal(result.diagnostics.length,0);
  const mod={exports:{}};modules.set(file,mod);
  const require=createRequire(file);
  new Function('require','module','exports',result.outputText)(name=>name.startsWith('./')?load(resolve(dirname(file),name+'.ts')):require(name),mod,mod.exports);
  return mod.exports;
}
const {forward,reviewedProxyOperations,allowedOperation}=load(resolve(root,'lib/firefly/proxy.ts'));
const auth={base:'http://fixture.invalid',token:'synthetic-only'};
const range='?start=2025-02-01&end=2025-02-28';
const date='2025-02-02T12:00:00+08:00';
const account={name:'Test account',active:true,include_net_worth:true};
const split={type:'withdrawal',date,amount:'12345678901234567890.012345678901',description:'Synthetic',currency_code:'PHP',source_id:'1',destination_name:'Test shop',notes:'preserve text',tags:['test'],reconciled:false};
const flags={apply_rules:false,fire_webhooks:true};
const bill={name:'Subscription',amount_min:'1.00',amount_max:'2.00',date,repeat_freq:'monthly',skip:0,active:true,notes:null};
const budget={name:'Budget',active:true,fire_webhooks:true};
const limit={amount:'100.00',start:'2025-02-01',end:'2025-02-28',currency_code:'PHP',notes:null,fire_webhooks:true};
const goal={name:'Goal',target_amount:'100.00',start_date:'2025-02-01',target_date:'2025-12-31'};
const allocations=[{account_id:'1',current_amount:'0.00'}];
const recur={title:'Schedule',active:true,apply_rules:true,notes:'',first_date:'2025-02-01',repeat_until:null,repetitions:[{type:'monthly',moment:'1',skip:0,weekend:1}]};
const template={description:'Test schedule',amount:'1.00',source_id:'1',destination_id:'2',category_id:'3'};
const rule={title:'Rule',active:true,stop_processing:false};
const clause={value:'test',active:true,stop_processing:false,order:1};
const logic={trigger:'manual-activation',strict:true,triggers:[{...clause,type:'description_contains',prohibited:false}],actions:[{...clause,type:'set_category'}]};
const group={title:'Group',description:null,active:true};
const category={name:'Category',notes:null,color:null};
const tag={tag:'Tag',description:null};
const validWrites=[
 ['POST','accounts',{...account,type:'asset',currency_code:'PHP',opening_balance:'-10.00',opening_balance_date:'2025-02-01T00:00:00',account_role:'ccAsset',credit_card_type:'monthlyFull',monthly_payment_date:'2025-02-01T00:00:00',interest:'0'}],
 ['PUT','accounts/1',{...account,notes:null,iban:null,order:1}],
 ['POST','bills',{...bill,currency_code:'PHP'}],['PUT','bills/1',bill],
 ['POST','budgets',budget],['PUT','budgets/1',budget],
 ['POST','budgets/1/limits',{...limit,budget_id:'1'}],['PUT','budgets/1/limits/1',limit],
 ['POST','categories',category],['PUT','categories/1',category],
 ['POST','currencies',{code:'ABC',name:'Custom',symbol:'A',decimal_places:12,enabled:true}],['PUT','currencies/ABC',{name:'Custom',symbol:'A'}],
 ['POST','currencies/ABC/enable'],['POST','currencies/ABC/disable'],['POST','currencies/ABC/primary'],
 ['POST','piggy-banks',{...goal,notes:'',transaction_currency_code:'PHP',transaction_currency_id:'42',accounts:allocations}],['PUT','piggy-banks/1',{accounts:allocations}],
 ['POST','recurrences',{...recur,type:'withdrawal',transactions:[{...template,currency_code:'PHP'}]}],['PUT','recurrences/1',{...recur,transactions:[{id:'10',...template}]}],
 ['POST','rule-groups',group],['PUT','rule-groups/1',group],
 ['POST','rules',{...rule,...logic,rule_group_id:'1'}],['PUT','rules/1',rule],['POST','rules/1/trigger'+range],
 ['POST','tags',tag],['PUT','tags/1',tag],
 ['POST','transaction-links',{link_type_id:'3',inward_id:'10',outward_id:'11',notes:'Test link'}],
 ['POST','transactions',{...flags,error_if_duplicate_hash:true,group_title:null,transactions:[split]}],['PUT','transactions/1',{...flags,transactions:[{transaction_journal_id:'10',category_id:null,category_name:null,bill_id:null,budget_id:null,notes:null,tags:[]}]}],
];
// Test all existing bodyless deletes, not account deletion (still denied at the route).
for(const operation of reviewedProxyOperations.filter(s=>s.startsWith('DELETE '))){
  const path=operation.split(' ')[1].slice(4).replaceAll('{id}','1').replaceAll('{code}','ABC');validWrites.push(['DELETE',path]);
}
function route(path){return path.split('?')[0].split('/');}
async function call(method,path,body,options={}){
  const sent=[];const old=globalThis.fetch;
  globalThis.fetch=async (url,init)=>{sent.push({url,init});return new Response(null,{status:204});};
  try{
    const raw=options.raw===true?body:body===undefined?undefined:JSON.stringify(body);
    const result=await forward(new Request('http://ledgerly.invalid/api/ff/v1/'+path,{method,body:raw,headers:raw===undefined?{}:{'Content-Type':options.type??'application/json'}}),route(path),auth);
    return {status:result.status,sent};
  }finally{globalThis.fetch=old;}
}
const bodyOf=r=>r.sent[0].init.body===undefined?undefined:JSON.parse(new TextDecoder().decode(r.sent[0].init.body));
test('positive coverage includes every reviewed POST, PUT and DELETE operation',()=>{
 const actual=new Set(validWrites.map(([method,path])=>method+' '+route(path).join('/')));
 for(const op of reviewedProxyOperations.filter(s=>!s.startsWith('GET '))){
   const [method,p]=op.split(' ');const sample=method+' '+p.slice(4).replaceAll('{id}','1').replaceAll('{code}','ABC');
   assert.ok(actual.has(sample),op);
 }
 for(const [method,path] of validWrites)assert.equal(allowedOperation(route(path),method),true,method+' '+path);
 assert.equal(validWrites.length,reviewedProxyOperations.filter(s=>!s.startsWith('GET ')).length);
});
for(const [method,path,body] of validWrites)test(`valid ${method} ${path}`,async()=>{
 const r=await call(method,path,body);assert.equal(r.status,204);assert.equal(r.sent.length,1);
 assert.deepEqual(bodyOf(r),body===undefined&&method==='POST'?{}:body);
 assert.equal(new Headers(r.sent[0].init.headers).get('authorization'),'Bearer synthetic-only');
});
test('valid alternate edit branches: liability, allocation, template identity, rule logic, precise cross-currency',async()=>{
 const cases=[
  ['POST','accounts',{...account,type:'liability',currency_code:'PHP',opening_balance:'100.00',opening_balance_date:date,liability_type:'loan',liability_direction:'debit',interest:'2.50',interest_period:'yearly'}],
  ['PUT','piggy-banks/1',{...goal,target_date:null}],
  ['PUT','recurrences/1',{title:'Advanced metadata',active:false,apply_rules:false,notes:'',transactions:[{id:'1'},{id:'2'}]}],
  ['PUT','rules/1',{...rule,...logic}],
  ['POST','transactions',{...flags,error_if_duplicate_hash:true,transactions:[{...split,type:'transfer',destination_name:undefined,destination_id:'2',foreign_currency_code:'USD',foreign_amount:'0.123456789012'}]}],
  ['PUT','transactions/1',{...flags,transactions:[{transaction_journal_id:'10',amount:'0.123456789012',currency_code:'PHP',foreign_amount:'1.234567890123',foreign_currency_code:'USD'}]}],
  ['PUT','transactions/1',{...flags,transactions:[{transaction_journal_id:'10'},{transaction_journal_id:'11',tags:['unchanged','new']}]}],
 ];
 for(const [method,path,body] of cases){const r=await call(method,path,body);assert.equal(r.status,204,method+' '+path);assert.deepEqual(bodyOf(r),JSON.parse(JSON.stringify(body)));}
});
const validReads=[['link-types','?page=1&limit=50'],['transaction-journals/1/links','?page=1&limit=50'],['accounts','?page=1&limit=50&type=all&active=false&date=2025-02-01'],['accounts/1','?date=2025-02-01'],['accounts/1/transactions',range+'&page=2&limit=50'],['accounts/1/transactions',range+'&page=2&limit=50&type=all'],['search/accounts','?query=My%20account&field=name&type=all&page=1&limit=50'],['search/transactions','?query=description_contains%3A%22A%26B%22&page=1&limit=50'],['autocomplete/transactions','?query=coffee&limit=10'],['rules/1/test',range],['summary/basic','?start=2025-02-01&end=2025-02-01'],['insight/expense/total',range],['bills',range+'&limit=50&page=1'],['budgets/1/limits',range]];
test('all reviewed GET operations accept current request shapes and keep query meaning',async()=>{
 const examples=new Map(validReads);
 for(const op of reviewedProxyOperations.filter(s=>s.startsWith('GET '))){
  const path=op.split(' ')[1].slice(4).replaceAll('{id}','1');const query=examples.get(path)??'';
  const r=await call('GET',path+query);assert.equal(r.status,204,path);assert.equal(r.sent.length,1);
  assert.deepEqual([...new URL(r.sent[0].url).searchParams],[...new URL('http://test.invalid/'+path+query).searchParams]);assert.equal(r.sent[0].init.body,undefined);
 }
});
test('invalid JSON, arrays, scalars, empty bodies and unknown fields never reach upstream',async()=>{
 for(const body of ['{','null','[]','42','"abc"','{}','{"name":"valid","__proto__":{}}']){const r=await call('POST','categories',body,{raw:true});assert.equal(r.status,400,body);assert.equal(r.sent.length,0);}
 assert.equal((await call('POST','categories')).status,400);
 for(const [method,path,body] of validWrites.filter(x=>x[2]!==undefined)){const r=await call(method,path,{...body,unexpected_field:true});assert.equal(r.status,400,path);assert.equal(r.sent.length,0);}
});
test('unsupported or ambiguous nested mutations never reach upstream',async()=>{
 const invalid=[
  ['PUT','bills/1',{...bill,currency_code:'USD'}],['PUT','accounts/1',{...account,opening_balance:'100'}],['PUT','currencies/ABC',{name:'A',symbol:'A',enabled:false}],
  ['PUT','transactions/1',{...flags,transactions:[{transaction_journal_id:'1',type:'deposit'}]}],['PUT','transactions/1',{...flags,transactions:[{transaction_journal_id:'1',reconciled:true}]}],['PUT','transactions/1',{...flags,transactions:[{transaction_journal_id:'1'},{transaction_journal_id:'1'}]}],
  ['POST','transactions',{...flags,error_if_duplicate_hash:true,transactions:[{...split,amount:12.34}]}],['POST','transactions',{...flags,error_if_duplicate_hash:true,transactions:[{...split,foreign_amount:'10'}]}],['POST','transactions',{...flags,error_if_duplicate_hash:true,transactions:[{...split,type:'reconciliation'}]}],
  ['POST','budgets/1/limits',{...limit,budget_id:'2'}],['PUT','recurrences/1',{title:'X',active:true,apply_rules:true,transactions:[{id:'1'},{id:'1'}]}],
  ['PUT','piggy-banks/1',{accounts:[{account_id:'1',current_amount:0}]}],['PUT','rules/1',{...rule,...logic,actions:[{...clause,type:'delete_transaction'}]}],
  ['POST','rules/1/trigger'+range,{apply_rules:true}],['POST','currencies/ABC/enable',{enabled:true}],['DELETE','transactions/1',{}],
 ];
 for(const [method,path,body] of invalid){const r=await call(method,path,body);assert.equal(r.status,400,method+' '+path);assert.equal(r.sent.length,0);}
});
test('reject unexpected, repeated, bracketed, invalid or oversized query parameters before forwarding',async()=>{
 const cases=[['GET','accounts/1/transactions?type=reconciliation'],['GET','accounts/1/transactions?type=all&type=all'],['GET','transactions?type=all'],['GET','accounts?type=all&type=all'],['GET','accounts?active=1'],['GET','accounts?limit=51'],['GET','accounts?page=0'],['GET','accounts?date=2025-02-30'],['GET','summary/basic?start=2025-02-02&end=2025-02-01'],['GET','accounts?limit%5B%5D=50'],['GET','accounts?_method=DELETE'],['GET','rules/1/test'],['POST','rules/1/trigger'],['POST','rules/1/trigger?start=2025-02-01'],['POST','rules/1/trigger'+range+'&accounts%5B%5D=1'],['POST','rules/1/trigger'+range+'&end=2025-12-31'],['PUT','accounts/1?active=false'],['DELETE','transactions/1?start=2025-02-01'],['GET','search/transactions?query='+'x'.repeat(17_000)]];
 for(const [method,path] of cases){const r=await call(method,path);assert.equal(r.status,400,path.slice(0,100));assert.equal(r.sent.length,0);}
});
test('query is canonicalized; no raw semicolon parameter can be reinterpreted downstream',async()=>{
 const r=await call('GET','search/transactions?query=abc;_method=DELETE');assert.equal(r.status,204);assert.equal(r.sent[0].url,'http://fixture.invalid/api/v1/search/transactions?query=abc%3B_method%3DDELETE');
});
test('JSON is reserialized after validation so ambiguous original bytes are not forwarded',async()=>{
 const r=await call('POST','categories','{"name":123,"name":"valid","notes":null}',{raw:true});assert.equal(r.status,204);assert.equal(new TextDecoder().decode(r.sent[0].init.body),'{"name":"valid","notes":null}');
});
test('existing content type and 2 MiB body size limits are enforced',async()=>{
 const plain=await call('POST','categories','plain',{raw:true,type:'text/plain'});assert.equal(plain.status,415);assert.equal(plain.sent.length,0);
 const big=await call('POST','categories',{name:'x'.repeat(2*1024*1024)});assert.equal(big.status,413);assert.equal(big.sent.length,0);
});

test('verified reference and date fields pass unchanged on create, edit and clear',async()=>{
 const refs={internal_reference:'internal',external_id:'external',external_url:'https://example.invalid/invoice',interest_date:date,book_date:date,process_date:date,due_date:date,payment_date:date,invoice_date:date};
 const clear=Object.fromEntries(Object.keys(refs).map(k=>[k,null]));
 for(const [method,path,body] of [['POST','transactions',{...flags,error_if_duplicate_hash:true,transactions:[{...split,...refs}]}],['PUT','transactions/1',{...flags,transactions:[{transaction_journal_id:'1',...refs}]}],['PUT','transactions/1',{...flags,transactions:[{transaction_journal_id:'1',...clear}]}]]){
   const r=await call(method,path,body);assert.equal(r.status,204);assert.equal(r.sent.length,1);assert.deepEqual(bodyOf(r),body);
 }
});
test('invalid references and unapproved fields are denied without forwarding',async()=>{
 for(const metadata of [{external_url:'javascript:alert(1)'},{external_url:'//example.invalid'},{external_url:'https://user:password@example.invalid'},{external_url:'https://example.invalid/a b'},{external_id:123},{internal_reference:[]},{book_date:'2025-02-30T12:00:00+08:00'},{interest_date:123},{sepa_cc:'not approved'}]){
   const r=await call('PUT','transactions/1',{...flags,transactions:[{transaction_journal_id:'1',...metadata}]});assert.equal(r.status,400,JSON.stringify(metadata));assert.equal(r.sent.length,0);
 }
});

test('foreign income and expense pairs pass intact on create and update',async()=>{
 for(const type of ['withdrawal','deposit']){
  const body={...flags,error_if_duplicate_hash:true,transactions:[{...split,type,foreign_currency_code:'USD',foreign_amount:'2.00'}]};
  const r=await call('POST','transactions',body);assert.equal(r.status,204);assert.deepEqual(bodyOf(r),body);
 }
 const body={...flags,transactions:[{transaction_journal_id:'1',foreign_currency_code:'USD',foreign_amount:'3.00'},{transaction_journal_id:'2'}]};const r=await call('PUT','transactions/1',body);assert.equal(r.status,204);assert.deepEqual(bodyOf(r),body);
});
test('reject partial, null, same-currency and nonpositive foreign pairs before forwarding',async()=>{
 for(const pair of [{foreign_amount:'2'},{foreign_currency_code:'USD'},{foreign_amount:null,foreign_currency_code:null},{foreign_amount:'0',foreign_currency_code:'USD'},{foreign_amount:2,foreign_currency_code:'USD'},{currency_code:'PHP',foreign_amount:'2',foreign_currency_code:'PHP'}]){
  const r=await call('PUT','transactions/1',{...flags,transactions:[{transaction_journal_id:'1',...pair}]});assert.equal(r.status,400);assert.equal(r.sent.length,0);
 }
 const r=await call('POST','transactions',{...flags,error_if_duplicate_hash:true,transactions:[{...split,foreign_currency_code:'PHP',foreign_amount:'2'}]});assert.equal(r.status,400);assert.equal(r.sent.length,0);
});

test('transaction link input policy rejects self links, wrong IDs and unknown fields',async()=>{
 const valid={link_type_id:'3',inward_id:'10',outward_id:'11'};
 for(const body of [{...valid,outward_id:'10'},{...valid,inward_id:10},{...valid,link_type_name:'Paid'},{...valid,notes:123}]){const r=await call('POST','transaction-links',body);assert.equal(r.status,400);assert.equal(r.sent.length,0);}
 assert.equal(allowedOperation(['transaction-links','1'],'PUT'),false);assert.equal(allowedOperation(['link-types'],'POST'),false);
});

test('goal linking permits only a single native transfer, numeric ID, and disabled rule/webhook execution',async()=>{
 const base={...split};delete base.destination_name;
 const tx={...base,type:'transfer',amount:'12.34',destination_id:'2',piggy_bank_id:1};
 const body={apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,transactions:[tx]};
 const r=await call('POST','transactions',body);assert.equal(r.status,204);assert.deepEqual(bodyOf(r),body);
 for(const invalid of [{...body,apply_rules:true},{...body,fire_webhooks:true},{...body,transactions:[tx,tx]},...['1',0,null,2147483648].map(piggy_bank_id=>({...body,transactions:[{...tx,piggy_bank_id}]})),...([{type:'withdrawal'},{amount:'1.234'},{destination_id:'1'},{foreign_currency_code:'USD',foreign_amount:'2.00'}].map(p=>({...body,transactions:[{...tx,...p}]})))]){const rejected=await call('POST','transactions',invalid);assert.equal(rejected.status,400);assert.equal(rejected.sent.length,0);}
 const update=await call('PUT','transactions/1',{...flags,transactions:[{transaction_journal_id:'10',piggy_bank_id:1}]});assert.equal(update.status,400);assert.equal(update.sent.length,0);
 for(const path of ['transactions/1/piggy-bank-events','piggy-banks/1/events']){const read=await call('GET',path+'?page=1&limit=50');assert.equal(read.status,204);assert.equal(allowedOperation(route(path),'POST'),false);}
});

test('selected counterparty updates use the existing group PUT without enabling the native account-wide move',async()=>{
 const body={apply_rules:false,fire_webhooks:false,group_title:'Split group',transactions:[{transaction_journal_id:'10',source_id:'1',destination_id:'5'},{transaction_journal_id:'11',source_id:'2',destination_id:'5'}]};
 const r=await call('PUT','transactions/1',body);assert.equal(r.status,204);assert.deepEqual(bodyOf(r),body);
 assert.equal(allowedOperation(['data','bulk','transactions'],'POST'),false);
});

test('cash names are accepted only in the verified ordinary peer geometry',async()=>{
 const rest={...split};const asset=rest.source_id;delete rest.source_id;delete rest.destination_name;
 const expense={...rest,source_id:asset,destination_name:''};
 const income={...rest,type:'deposit',destination_id:asset,source_name:''};
 for(const tx of [expense,income]){const body={...flags,error_if_duplicate_hash:true,transactions:[tx]};const r=await call('POST','transactions',body);assert.equal(r.status,204);assert.deepEqual(bodyOf(r),body);}
 for(const tx of [{...expense,type:'transfer'},{...income,type:'withdrawal'},{...expense,source_id:undefined,source_name:''},{...expense,destination_id:'2'},{...expense,destination_name:' '},{...income,type:'transfer'}]){const r=await call('POST','transactions',{...flags,error_if_duplicate_hash:true,transactions:[tx]});assert.equal(r.status,400);assert.equal(r.sent.length,0);}
 for(const tx of [{transaction_journal_id:'10',source_id:'1',destination_name:''},{transaction_journal_id:'10',destination_id:'1',source_name:''}]){const body={...flags,transactions:[tx]};const r=await call('PUT','transactions/1',body);assert.equal(r.status,204);assert.deepEqual(bodyOf(r),body);}
 for(const tx of [{transaction_journal_id:'10',destination_name:''},{transaction_journal_id:'10',source_id:'1',destination_name:'',destination_id:'2'},{transaction_journal_id:'10',source_name:'',destination_name:''},{transaction_journal_id:'10',source_id:'1',destination_name:' '},{transaction_journal_id:'10',source_id:'1',destination_name:'',type:'withdrawal'},{transaction_journal_id:'10',source_id:'1',destination_name:'',reconciled:true}]){const r=await call('PUT','transactions/1',{...flags,transactions:[tx]});assert.equal(r.status,400);assert.equal(r.sent.length,0);}
});
