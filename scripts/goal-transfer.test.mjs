import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
const root=fileURLToPath(new URL('../lib/firefly/',import.meta.url));
const group={id:'10',splits:[{journalId:'20',type:'transfer'}]};
const event={id:'1',type:'piggy_bank_events',attributes:{amount:'12.34',currency_code:'PHP',transaction_group_id:'10',transaction_journal_id:'20'}};
function setup(read){
  const calls=[],modules=new Map();
  const client={GET:async(path,options)=>{calls.push([path,options]);return read(path,options);}};
  function load(file){
    if(file===resolve(root,'client.ts'))return {createFireflyClient:()=>client};
    if(file===resolve(root,'accounts-api.ts'))return {AccountApiError:class extends Error{constructor(status){super('API failure');this.status=status;}}};
    if(file===resolve(root,'goals-api.ts'))return {loadGoals:()=>{throw Error('Unexpected goal list');}};
    // Guard/identity tests do not perform financial arithmetic. Fail if an arithmetic helper is invoked.
    if(file===resolve(root,'../money/decimal.ts'))return {addDecimal:()=>{throw Error('Unexpected arithmetic');},compareDecimal:()=>{throw Error('Unexpected arithmetic');}};
    if(modules.has(file))return modules.get(file).exports;
    const result=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});assert.equal(result.diagnostics.length,0);
    const mod={exports:{}};modules.set(file,mod);
    new Function('require','module','exports',result.outputText)(name=>{assert.ok(name.startsWith('.'));return load(resolve(dirname(file),name+'.ts'));},mod,mod.exports);return mod.exports;
  }
  return {api:load(resolve(root,'goal-transfer-api.ts')),model:load(resolve(root,'goal-transfer-model.ts')),calls};
}
const page=(items,total=items.length,current=1,per=50,pages=Math.max(1,Math.ceil(total/per)))=>({data:{data:items,meta:{pagination:{total,count:items.length,per_page:per,current_page:current,total_pages:pages}}},response:{ok:true,status:200}});
test('goal transfer guard reads by group ID and permits only an empty complete event list',async()=>{const {api,calls}=setup(()=>page([]));await api.requireUnlinkedTransfer(group);assert.equal(calls.length,1);assert.equal(calls[0][0],'/v1/transactions/{id}/piggy-bank-events');assert.deepEqual(calls[0][1].params,{path:{id:'10'},query:{page:1,limit:50}});});
test('matching goal event protects a transfer group',async()=>{const {api}=setup(()=>page([event]));await assert.rejects(api.requireUnlinkedTransfer(group),/Goal-linked transfers are read-only/);});
test('failed, malformed and mismatched event reads block mutation',async()=>{for(const read of [()=>{throw Error('network');},()=>({response:{ok:false,status:404}}),()=>page([{...event,attributes:{...event.attributes,transaction_group_id:'11'}}]),()=>page([{...event,attributes:{...event.attributes,transaction_journal_id:null}}]),()=>page([{...event,attributes:{...event.attributes,amount:12.34}}]),()=>page([],1)]){const {api}=setup(read);await assert.rejects(api.requireUnlinkedTransfer(group),/Goal association could not be verified/);}});
test('non-transfer mutation paths do not add event requests',async()=>{const {api,calls}=setup(()=>{throw Error('Unexpected read');});await api.requireUnlinkedTransfer({...group,splits:[{...group.splits[0],type:'withdrawal'}]});assert.equal(calls.length,0);});
test('goal event lists paginate fully and detect repeated event identities',async()=>{const second={...event,id:'2'};const {api,calls}=setup((_,o)=>o.params.query.page===1?page([event],2,1,1,2):page([second],2,2,1,2));const events=await api.loadGoalEvents('7');assert.deepEqual(events.map(e=>e.id),['1','2']);assert.equal(calls.length,2);const repeated=setup((_,o)=>page([event],2,o.params.query.page,1,2));await assert.rejects(repeated.api.loadGoalEvents('7'));});
test('numeric goal IDs are constrained to positive int32 values and null journal identities cannot match',()=>{const {model}=setup(()=>page([]));assert.equal(model.numericGoalId('2147483647'),2147483647);for(const id of ['0','01','1e2','2147483648','abc'])assert.throws(()=>model.numericGoalId(id));const e=model.mapGoalEvent({...event,attributes:{...event.attributes,transaction_journal_id:null}});assert.equal(model.eventMatchesGroup(e,{...group,splits:[{journalId:null,type:'transfer'}]}),false);});
