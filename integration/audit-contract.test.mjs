import test from 'node:test';
import assert from 'node:assert/strict';
import { nextDay, reportDay, collectFiltered, relativeOrder, probeAudit } from './audit-contract.mjs';
const tz='Asia/Manila';
const group=(id,...dates)=>({id,attributes:{transactions:dates.map(date=>({date}))}});
const page=(current_page,total_pages,total,data)=>({data,meta:{pagination:{current_page,total_pages,total}}});
test('month boundary',()=>assert.equal(nextDay('2025-02-28'),'2025-03-01'));
test('year boundary',()=>assert.equal(nextDay('2025-12-31'),'2026-01-01'));
test('leap year',()=>assert.equal(nextDay('2024-02-28'),'2024-02-29'));
test('late evening remains on reporting day',()=>assert.equal(reportDay('2025-02-28T23:50:00+08:00',tz),'2025-02-28'));
test('different offset crosses reporting timezone boundary',()=>assert.equal(reportDay('2025-02-28T23:50:00-05:00',tz),'2025-03-01'));
test('collect all pages before excluding adjacent-day splits',async()=>{
  const seen=[];const data=[page(1,3,3,[group('1','2025-03-01T01:00:00+08:00')]),page(2,3,3,[group('2','2025-02-28T23:50:00+08:00','2025-02-28T23:50:00-05:00')]),page(3,3,3,[group('3','2025-02-28T01:00:00+08:00')])];
  const result=await collectFiltered(async p=>{seen.push(p);return data[p-1];},'2025-02-28','2025-02-28',tz);assert.deepEqual(seen,[1,2,3]);assert.equal(result.length,2);assert.equal(result[0].date,'2025-02-28T23:50:00+08:00');
});
test('incomplete pages fail closed',async()=>assert.rejects(collectFiltered(async()=>page(1,1,2,[group('1','2025-02-28T01:00:00+08:00')]),'2025-02-28','2025-02-28',tz),/Incomplete/));
test('duplicate pages fail closed',async()=>assert.rejects(collectFiltered(async p=>page(p,2,2,[group('1','2025-02-28T01:00:00+08:00')]),'2025-02-28','2025-02-28',tz),/Duplicate/));
const acct=(id,order,type='asset')=>({id,attributes:{active:true,order,type}});
test('renumbering is not reordering',()=>{const r=relativeOrder([acct('1',0),acct('2',1),acct('3',2)],[acct('1',3),acct('2',4),acct('3',0)],new Set(['3']));assert.equal(r[0].sameSequence,true);});
test('relative reorder detected',()=>assert.equal(relativeOrder([acct('1',0),acct('2',1)],[acct('1',1),acct('2',0)],new Set())[0].sameSequence,false));
test('order ties flagged as ambiguous',()=>assert.equal(relativeOrder([acct('1',0),acct('2',0)],[acct('1',1),acct('2',2)],new Set())[0].ties,true));

// Test the new targeted mode against an isolated synthetic response adapter.
// This verifies probe routing/ownership, not Firefly balance semantics.
test('targeted scope audit creates only its own accounts and mutates only those IDs',async()=>{
 const accounts=new Map([['1',{id:'1',attributes:{name:'Original fixture',active:true,include_net_worth:true}}]]), writes=[], logs=[];
 const api=async path=>{
   const [route,query='']=path.split('?');const date=new URLSearchParams(query).get('date');
   const dated=x=>({...x,attributes:{...x.attributes,...(date?{current_balance_date:date}: {})}});
   if(route==='accounts')return {data:[...accounts.values()].map(dated),meta:{pagination:{total_pages:1}}};
   const id=/^accounts\/(\d+)$/.exec(route)?.[1];assert.ok(id&&accounts.has(id));return {data:dated(accounts.get(id))};
 };
 const raw=async(path,method='GET',body)=>{
   if(method==='GET'){
     if(path==='preferences/convert_to_primary')return {status:200,data:{data:{attributes:{data:false}}}};
     assert.match(path,/^summary\/basic\?/);return {status:200,data:{}};
   }
   writes.push({path,method,body});
   if(method==='POST') {assert.equal(path,'accounts');assert.match(body.name,/^Parity audit 0123456789 scope /);const id=String(accounts.size+1);const row={id,attributes:{...body}};accounts.set(id,row);return {status:200,data:{data:row}};}
   assert.equal(method,'PUT');const id=/^accounts\/(\d+)$/.exec(path)?.[1];assert.ok(id&&id!=='1'&&accounts.has(id));accounts.get(id).attributes={...accounts.get(id).attributes,...body};return {status:200,data:{}};
 };
 const result=await probeAudit(api,raw,{nonce:'0123456789',sections:['I7'],log:s=>logs.push(s)});
 assert.equal(result.incomplete,0);assert.equal(writes.filter(x=>x.method==='POST').length,4);assert.equal(writes.filter(x=>x.method==='PUT').length,16);
 assert.equal(accounts.get('1').attributes.name,'Original fixture');assert.ok(logs.some(s=>s.startsWith('DONE I7')));assert.ok(!logs.some(s=>/^DONE I[1-6]/.test(s)));
});
test('unknown targeted audit section rejected before any API access',async()=>{
 const forbidden=()=>assert.fail('Unexpected API call');await assert.rejects(probeAudit(forbidden,forbidden,{sections:['I1']}),/Unsupported targeted audit/);
});
