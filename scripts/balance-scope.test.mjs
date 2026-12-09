import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
function moduleSource(file){
  const result=ts.transpileModule(readFileSync(new URL('../lib/firefly/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
  assert.equal(result.diagnostics.length,0);return result.outputText;
}
const url=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const source=moduleSource('balance-scope.ts').replace('"./calendar-date"',JSON.stringify(url(moduleSource('calendar-date.ts'))));
const {balanceScope,snapshotDay,planNativeBalanceFallback}=await import(url(source));
const date='2025-02-28';
const a=(id,extra={})=>({id,type:'asset',active:true,code:'PHP',value:'10.00',date,...extra});
test('known account types and schema names remain separate',()=>{
 for(const t of ['asset','default','Asset account','Default account'])assert.equal(balanceScope(t),'asset');
 for(const t of ['loan','debt','mortgage','liability','liabilities','Loan'])assert.equal(balanceScope(t),'liability');
 for(const t of ['expense','revenue','Beneficiary account'])assert.equal(balanceScope(t),'counterparty');
 for(const t of ['initial-balance','Initial balance account','Import account','reconciliation','cash','Cash account'])assert.equal(balanceScope(t),'system');
 assert.equal(balanceScope('future-account'),'unknown');
});
test('snapshot dates preserve reported calendar day and reject malformed dates',()=>{
 for(const d of [date,date+'T23:59:59-05:00',date+'T23:59:59+08:00',date+'T23:59:59.123Z'])assert.equal(snapshotDay(d),date);
 for(const d of [null,123,'2025-02-30','2025-02-28oops','2025-02-28T99:99:00+08:00','2025-02-28T24:00:00Z'])assert.equal(snapshotDay(d),null);
});
test('fallback includes active balances regardless of role, net-worth flag or liability sign',()=>{
 const rows=[a('1',{include_net_worth:false,account_role:'ccAsset',value:'-10'}),a('2',{type:'loan',value:'-40',liability_direction:'debit'}),a('3',{type:'loan',value:'20',liability_direction:'credit'}),a('4',{code:'USD',value:'0'})];
 assert.deepEqual(planNativeBalanceFallback(rows,date),{eligible:rows,unavailable:new Set()});
});
test('inactive and nonfinancial accounts are outside fallback scope',()=>{
 const rows=[a('1'),a('2',{active:false}),a('3',{type:'expense',code:null}),a('4',{type:'initial-balance'}),a('5',{type:'cash',value:'-10.00'}),a('6',{type:'Cash account',code:null})];
 assert.deepEqual(planNativeBalanceFallback(rows,date),{eligible:[rows[0]],unavailable:new Set()});
});
test('unknown type or missing currency blocks all subtotals',()=>{
 for(const r of [a('2',{type:'unknown'}),a('2',{code:null}),a('2',{code:''}),a('2',{code:' PHP'})])assert.equal(planNativeBalanceFallback([a('1'),r],date),null);
});
test('missing status, balance or mismatched date invalidates only the known currency',()=>{
 for(const r of [a('2',{active:null}),a('2',{value:null}),a('2',{date:'2025-02-27'}),a('2',{date:null})]){
   const usd=a('3',{code:'USD'});const p=planNativeBalanceFallback([a('1'),r,usd],date);
   assert.deepEqual(p.unavailable,new Set(['PHP']));assert.deepEqual(p.eligible,[a('1'),usd]);
 }
});
test('duplicate or empty identity and invalid as-of date block aggregation',()=>{
 for(const rows of [[a('1'),a('1')],[a('')],[a(' ')]])assert.equal(planNativeBalanceFallback(rows,date),null);
 assert.equal(planNativeBalanceFallback([a('1')],'2025-02-30'),null);
});
test('empty complete selection is empty, never a fabricated zero',()=>assert.deepEqual(planNativeBalanceFallback([],date),{eligible:[],unavailable:new Set()}));
