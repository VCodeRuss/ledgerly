// Exercise the actual dependency-free collector without an application server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../lib/firefly/pagination.ts',import.meta.url),'utf8');
const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.equal(output.diagnostics.length,0);
const {collectPages,requireCompletePages,findPageItem,isCompleteSinglePage,requireCompleteSinglePage,requireCompleteTransactionPages}=await import(`data:text/javascript;base64,${Buffer.from(output.outputText).toString('base64')}`);
const p=(page,total,ids,perPage=2,totalPages=Math.max(1,Math.ceil(total/perPage)))=>({items:ids.map(id=>({id:String(id)})),pagination:{currentPage:page,total,count:ids.length,perPage,totalPages}});
const reader=(...pages)=>async n=>{assert.ok(n<=pages.length,'Unexpected fetch');return pages[n-1];};
const incomplete=async (fetch,reason,options)=>{const result=await collectPages(fetch,options);assert.equal(result.complete,false);assert.equal(result.reason,reason);return result;};

test('empty collections support zero and one total page',async()=>{for(const n of [0,1])assert.deepEqual(await collectPages(reader(p(1,0,[],50,n))),{complete:true,items:[]});});
test('multiple pages and short final page return all IDs in order',async()=>{assert.deepEqual(await requireCompletePages(reader(p(1,5,[1,2]),p(2,5,[3,4]),p(3,5,[5]))),[1,2,3,4,5].map(id=>({id:String(id)})));});
test('server-selected page size is respected',async()=>{assert.equal((await requireCompletePages(reader(p(1,2,[1],1),p(2,2,[2],1)))).length,2);});
test('repeated page number is incomplete',async()=>{const result=await incomplete(reader(p(1,4,[1,2]),p(1,4,[1,2])),'metadata');assert.equal(result.items.length,2);});
test('duplicate IDs across or within pages fail closed',async()=>{await incomplete(reader(p(1,4,[1,2]),p(2,4,[2,3])),'duplicate');await incomplete(reader(p(1,2,[1,1])),'duplicate');await incomplete(reader(p(1,1,[''])),'duplicate');});
test('changing total, page size or total pages cannot masquerade as complete',async()=>{await incomplete(reader(p(1,4,[1,2]),p(2,3,[3])),'metadata');await incomplete(reader(p(1,4,[1,2]),p(2,4,[4],3)),'metadata');await incomplete(reader(p(1,4,[1,2],2,1)),'metadata');});
test('short intermediate page, inconsistent count and nonempty zero total fail',async()=>{await incomplete(reader(p(1,4,[1])),'metadata');const page=p(1,2,[1,2]);page.pagination.count=1;await incomplete(reader(page),'metadata');await incomplete(reader(p(1,0,[1])),'metadata');});
test('failed later fetch preserves original error but never returns a complete list',async()=>{const failure=Object.assign(new Error('unavailable'),{status:503});const fetch=async n=>{if(n===1)return p(1,4,[1,2]);throw failure;};const result=await incomplete(fetch,'read');assert.equal(result.items.length,2);assert.equal(result.error,failure);await assert.rejects(requireCompletePages(fetch),e=>e===failure);});
test('limits stop without extra requests and incomplete totals cannot be used',async()=>{let calls=0;const fetch=async n=>{calls++;return p(n,6,[2*n-1,2*n]);};await incomplete(fetch,'limit',{maxPages:2});assert.equal(calls,2);calls=0;const result=await incomplete(fetch,'limit',{maxItems:3});assert.equal(calls,2);assert.equal(result.items.length,2);await assert.rejects(requireCompletePages(fetch,{maxPages:1}),/complete list/);});
test('cancellation before fetch and between pages is propagated',async()=>{const a=new AbortController();a.abort();await assert.rejects(collectPages(async()=>{assert.fail('must not fetch');},{signal:a.signal}),{name:'AbortError'});const b=new AbortController();let calls=0;await assert.rejects(collectPages(async(n,signal)=>{assert.equal(signal,b.signal);calls++;b.abort();return p(n,4,[1,2]);},{signal:b.signal}),{name:'AbortError'});assert.equal(calls,1);});
test('historical lookup stops on match, scans completely when missing and rejects incomplete lookup',async()=>{let calls=0;const fetch=async n=>{calls++;return p(n,4,[n*2-1,n*2]);};assert.deepEqual(await findPageItem(fetch,a=>a.id==='1'),{id:'1'});assert.equal(calls,1);assert.equal(await findPageItem(fetch,a=>a.id==='9'),undefined);assert.equal(calls,3);await assert.rejects(findPageItem(fetch,a=>a.id==='9',{maxPages:1}),/complete list/);});
test('rule preview accepts only a complete unique single page',()=>{assert.equal(isCompleteSinglePage(p(1,2,[1,2])),true);assert.equal(isCompleteSinglePage(p(1,0,[],2,0)),true);for(const page of [p(1,4,[1,2]),p(2,2,[1,2]),p(1,2,[1,1]),p(1,4,[1,2],2,1)])assert.equal(isCompleteSinglePage(page),false);});
test('10,000 synthetic IDs across 200 pages complete without requesting page 201',async()=>{let calls=0;const items=await requireCompletePages(async n=>{calls++;return p(n,10000,Array.from({length:50},(_,i)=>(n-1)*50+i+1),50);});assert.equal(calls,200);assert.equal(items.length,10000);assert.equal(items.at(-1).id,'10000');});

test("unpageable operation rejects incomplete responses",()=>{assert.deepEqual(requireCompleteSinglePage(p(1,1,[1])),[{id:"1"}]);assert.throws(()=>requireCompleteSinglePage(p(1,4,[1,2])),/complete list/);});

// Reconstruct the observed 45/50/6 group page lengths and 107 unique journals.
// The report did not log meta.count; exercise both plausible count bases.
function transactionPage(page,total,groups,perPage=50,countBasis='rows') {
  const items=groups.map(([id,...journals])=>({id:String(id),splits:journals.map(journalId=>({journalId:journalId===null?null:String(journalId)}))}));
  return {items,pagination:{currentPage:page,total,count:countBasis==='journals'?items.reduce((n,g)=>n+g.splits.length,0):items.length,perPage,totalPages:Math.max(1,Math.ceil(total/perPage))}};
}
test('live-shaped 101 groups and 107 journals complete across all three pages',async()=>{
  let j=0; const groups=Array.from({length:101},(_,i)=>[i+1,++j,...(i<6?[++j]:[])]);
  for(const basis of ['rows','journals']){
    const pages=[groups.slice(0,45),groups.slice(45,95),groups.slice(95)].map((g,i)=>transactionPage(i+1,107,g,50,basis));
    const all=await requireCompleteTransactionPages(reader(...pages));assert.equal(all.length,101);assert.equal(all.flatMap(g=>g.splits).length,107);
    await assert.rejects(requireCompletePages(reader(...pages)),/complete list/);
  }
});
test('transaction collector supports empty and unsplit lists',async()=>{
  assert.deepEqual(await requireCompleteTransactionPages(reader(transactionPage(1,0,[]))),[]);
  assert.equal((await requireCompleteTransactionPages(reader(transactionPage(1,2,[[1,1],[2,2]])))).length,2);
});
test('transaction collector rejects a missing or extra journal and invalid split IDs',async()=>{
  for(const page of [transactionPage(1,3,[[1,1],[2,2]]),transactionPage(1,1,[[1,1,2]]),transactionPage(1,1,[[1,null]]),transactionPage(1,1,[[1]]),transactionPage(1,1,[[1,' ']])])await assert.rejects(requireCompleteTransactionPages(reader(page)),/complete list/);
});
test('duplicate groups and journals, within or across pages, fail closed',async()=>{
  for(const groups of [[[1,1],[1,2]],[[1,1],[2,1]],[[1,1,1]]])await assert.rejects(requireCompleteTransactionPages(reader(transactionPage(1,2,groups))),/complete list/);
  await assert.rejects(requireCompleteTransactionPages(reader(transactionPage(1,2,[[1,1]],1),transactionPage(2,2,[[2,1]],1))),/complete list/);
  await assert.rejects(requireCompleteTransactionPages(reader(transactionPage(1,2,[[1,1]],1),transactionPage(2,2,[[1,2]],1))),/complete list/);
});
test('transaction collector rejects metadata drift, wrong page, empty intermediate pages and invalid count',async()=>{
  const first=transactionPage(1,2,[[1,1]],1);
  for(const next of [transactionPage(2,3,[[2,2]],1),transactionPage(1,2,[[2,2]],1),transactionPage(2,2,[],1),{...transactionPage(2,2,[[2,2]],1),pagination:{...transactionPage(2,2,[[2,2]],1).pagination,count:3}}])await assert.rejects(requireCompleteTransactionPages(reader(first,next)),/complete list/);
});
test('transaction collector bounds both group and journal counts and propagates read errors and aborts',async()=>{
  await assert.rejects(requireCompleteTransactionPages(reader(transactionPage(1,3,[[1,1,2,3]])),{maxItems:2}),/complete list/);
  await assert.rejects(requireCompleteTransactionPages(reader(transactionPage(1,2,[[1,1]],1)),{maxPages:1}),/complete list/);
  const failure=new Error('read failed');await assert.rejects(requireCompleteTransactionPages(async()=>{throw failure;}),e=>e===failure);
  const controller=new AbortController();await assert.rejects(requireCompleteTransactionPages(async()=>{controller.abort();return transactionPage(1,1,[[1,1]]);},{signal:controller.signal}),{name:'AbortError'});
});

test('cross-page disjoint fragments require detail and return authoritative split order',async()=>{
  const pages=[transactionPage(1,3,[[1,11],[2,21]],2),transactionPage(2,3,[[1,12]],2)];
  const detail={id:'1',splits:[{journalId:'12'},{journalId:'11'}]};const calls=[];
  const all=await requireCompleteTransactionPages(reader(...pages),{fetchGroup:async id=>{calls.push(id);return detail;}});
  assert.deepEqual(calls,['1']);assert.deepEqual(all,[detail,pages[0].items[1]]);
});
test('live-shaped 118 groups and 128 journals with a cross-page fragment',async()=>{
  // Reconstruct 44/48/27 returned groups with one repeated group and nine other extra journals.
  let j=0;const groups=Array.from({length:118},(_,i)=>[i+1,++j,...(i<9?[++j]:[])]);
  const fragment=[44,++j];assert.equal(j,128);
  const pages=[groups.slice(0,44),[fragment,...groups.slice(44,91)],groups.slice(91)].map((g,i)=>transactionPage(i+1,128,g,50));
  const detail={id:'44',splits:[{journalId:String(groups[43][1])},{journalId:String(fragment[1])}]};
  const all=await requireCompleteTransactionPages(reader(...pages),{fetchGroup:async id=>{assert.equal(id,'44');return detail;}});
  assert.equal(all.length,118);assert.equal(all.flatMap(g=>g.splits).length,128);
});
test('same-page repeats and overlapping journals still reject even with detail reader',async()=>{
  const options={fetchGroup:async()=>assert.fail('Must reject before detail read')};
  await assert.rejects(requireCompleteTransactionPages(reader(transactionPage(1,2,[[1,1],[1,2]])),options),/complete list/);
  await assert.rejects(requireCompleteTransactionPages(reader(transactionPage(1,2,[[1,1]],1),transactionPage(2,2,[[1,1]],1)),options),/complete list/);
});
test('cross-page conflicting titles reject before detail read',async()=>{
  const a=transactionPage(1,2,[[1,1]],1),b=transactionPage(2,2,[[1,2]],1);a.items[0].title='A';b.items[0].title='B';
  await assert.rejects(requireCompleteTransactionPages(reader(a,b),{fetchGroup:async()=>assert.fail('Conflicting titles')}),/complete list/);
});
test('fragment detail rejects wrong group, wrong title, missing, duplicate and substituted journals',async()=>{
  const a=transactionPage(1,2,[[1,1]],1),b=transactionPage(2,2,[[1,2]],1);
  for(const [id,title,ids] of [['2',undefined,['1','2']],['1','changed',['1','2']],['1',undefined,['1']],['1',undefined,['1','1']],['1',undefined,['1','3']]]){
    await assert.rejects(requireCompleteTransactionPages(reader(a,b),{fetchGroup:async()=>({id,title,splits:ids.map(journalId=>({journalId}))})}),/complete list/);
  }
});
test('fragment detail read errors and cancellation propagate',async()=>{
  const a=transactionPage(1,2,[[1,1]],1),b=transactionPage(2,2,[[1,2]],1),failure=new Error('Detail failed');
  await assert.rejects(requireCompleteTransactionPages(reader(a,b),{fetchGroup:async()=>{throw failure;}}),e=>e===failure);
  const controller=new AbortController();await assert.rejects(requireCompleteTransactionPages(reader(a,b),{signal:controller.signal,fetchGroup:async(_id,signal)=>{assert.equal(signal,controller.signal);controller.abort();return {id:'1',splits:[{journalId:'1'},{journalId:'2'}]};}}),{name:'AbortError'});
});
