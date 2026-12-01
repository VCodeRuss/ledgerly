// Isolate the search model and local-storage parsing. Money operations are injected
// with an exact test comparator; production decimal.js behavior is covered by Vitest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
const root=fileURLToPath(new URL('../lib/',import.meta.url));
const cache=new Map();
function load(file){
  if(file===resolve(root,'money/decimal.ts')){
    const {decimalString}=load(resolve(root,'money/value.ts'));
    const scale=(v,places)=>{const [a,b='']=decimalString(v).split('.');const sign=a.startsWith('-')?-1n:1n;return sign*(BigInt(a.replace('-',''))*10n**BigInt(places)+BigInt(b.padEnd(places,'0')||'0'));};
    return {decimalString,absoluteDecimal:v=>decimalString(v).replace(/^-/,'') ,compareDecimal:(a,b)=>{const places=Math.max((a.split('.')[1]??'').length,(b.split('.')[1]??'').length);const x=scale(a,places),y=scale(b,places);return x===y?0:x>y?1:-1;},addDecimal:()=>{throw Error('Unused in search tests');}};
  }
  if(cache.has(file))return cache.get(file).exports;
  const r=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});assert.equal(r.diagnostics.length,0);
  const m={exports:{}};cache.set(file,m);new Function('require','module','exports',r.outputText)(name=>{assert.ok(name.startsWith('.'));return load(resolve(dirname(file),name+'.ts'));},m,m.exports);return m.exports;
}
const {emptyFilters,filterError,searchQuery,transactionRows}=load(resolve(root,'firefly/transactions-model.ts'));
const {addSavedFilter,parseSavedFilters}=load(resolve(root,'firefly/saved-transaction-filters.ts'));
const a={journalId:'11',description:'Coffee: café',amount:'12.34',date:'2025-06-16T12:00:00+08:00',notes:'violet',references:{internal_reference:'REF A',external_id:'ID A'},source:{id:'1'},destination:{id:'2'},category:{name:'Food'},tags:['A'],currency:{code:'PHP'},type:'withdrawal'};
const b={...a,journalId:'12',description:'Dinner',amount:'15.00',notes:'amber',references:{internal_reference:'REF B',external_id:'ID B'}};
const group={id:'100',title:'Group',splits:[a,b]};
const f=values=>({...emptyFilters,...values});
const ids=(groups,filters)=>transactionRows(groups,f(filters)).map(r=>r.split.journalId).sort();
test('structured metadata terms preserve quoted Unicode as a literal',()=>assert.equal(searchQuery(f({descriptionExact:'Coffee "café"',notes:'violet',internalReference:'REF A',externalId:'ID A'})),`description_is:${JSON.stringify('Coffee "café"')} notes_contains:"violet" internal_reference_is:"REF A" external_id_is:"ID A"`));
test('inclusive exact decimal boundaries and invalid range validation',()=>{assert.equal(filterError(f({min:'12.34',max:'12.34'})),null);assert.notEqual(filterError(f({min:'9007199254740993.02',max:'9007199254740993.01'})),null);assert.deepEqual(ids([group],{min:'12.34',max:'12.34'}),['11']);assert.notEqual(filterError(f({notes:'a\nb'})),null);});
test('every condition must match the same journal',()=>{assert.deepEqual(ids([group],{notes:'amber',externalId:'ID A'}),[]);assert.deepEqual(ids([group],{notes:'violet',externalId:'ID A'}),['11']);assert.deepEqual(ids([group],{descriptionExact:'coffee: café',category:'Food',tag:'A',currency:'PHP',account:'1',type:'withdrawal'}),['11']);});
test('partial group results merge by journal identity',()=>{assert.deepEqual(ids([{...group,splits:[a]},{...group,splits:[b]},{...group,splits:[a]}],{}),['11','12']);});
test('returned offset calendar days remain inclusive',()=>{assert.deepEqual(ids([group],{start:'2025-06-16',end:'2025-06-16'}),['11','12']);assert.deepEqual(ids([group],{start:'2025-06-17'}),[]);});
test('saved filters round trip, reject malformed records and duplicate names',()=>{const rows=addSavedFilter([],' Example ',f({notes:'violet'}));assert.deepEqual(parseSavedFilters(JSON.stringify(rows)),rows);assert.throws(()=>addSavedFilter(rows,'Example',emptyFilters));assert.deepEqual(parseSavedFilters(JSON.stringify([{name:'Bad',filters:f({min:'4',max:'3'})}])),[]);assert.deepEqual(parseSavedFilters('not JSON'),[]);assert.deepEqual(parseSavedFilters(JSON.stringify([{name:'Missing',filters:{notes:'x'}}])),[]);});
test('saved filter storage excludes injected fields and caps records',()=>{const rows=parseSavedFilters(JSON.stringify([{name:'Good',filters:{...emptyFilters,token:'do not retain',unknown_operator:'ignored'}}]));assert.deepEqual(rows,[{name:'Good',filters:emptyFilters}]);assert.deepEqual(parseSavedFilters(JSON.stringify(Array.from({length:21},(_,i)=>({name:String(i),filters:emptyFilters})))),[]);});
