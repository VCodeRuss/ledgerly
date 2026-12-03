import test from 'node:test';
import assert from 'node:assert/strict';
import {guardedReaderTransport} from './reconciliation-batch-read-live.mjs';
const c={id:'414',source:'413',group:'314',journals:[['334'],['335']]};
const token='synthetic-probe-token';
const opts={method:'GET',redirect:'manual',headers:{Authorization:`Bearer ${token}`}};
const url='http://localhost:18080/api/v1/accounts/414';
test('probe transport rejects every write, wrong origin, token, path and query before fetch',async()=>{
 let calls=0;const get=guardedReaderTransport(c,token,[],async()=>{calls++;return Response.json({});});
 for(const method of ['POST','PUT','PATCH','DELETE','HEAD'])await assert.rejects(get(url,{...opts,method}));
 for(const address of ['http://localhost:8080/api/v1/accounts/414','http://localhost:18080/api/v1/accounts/999','http://localhost:18080/api/v1/accounts/414?token=private','http://localhost:18080/api/v1/accounts/414?date=2026-01-01'])await assert.rejects(get(address,opts));
 await assert.rejects(get(url,{...opts,headers:{}}));await assert.rejects(get(url,{...opts,redirect:'follow'}));await assert.rejects(get(url,{...opts,body:'write'}));assert.equal(calls,0);
});
test('preserves real response status, headers and bytes; records drift without values',async()=>{
 const trace=[];let n=0;const get=guardedReaderTransport(c,token,trace,async()=>new Response(JSON.stringify({data:{id:'414',attributes:{current_balance:'100.00',current_balance_date:`private-date-${++n}`,name:'private-name'}}}),{status:200,headers:{'Content-Type':'application/json'}}));
 const first=await get(url,opts);assert.equal(first.status,200);assert.equal(first.headers.get('content-type'),'application/json');assert.equal((await first.json()).data.attributes.name,'private-name');
 await get(url,opts);assert.deepEqual(trace[1].changedFields,['current_balance_date']);assert.equal(trace[0].shape.attributesShape.current_balance,'string');assert.doesNotMatch(JSON.stringify(trace),/private-|synthetic-probe-token|100\.00/);
});
test('HTTP failure remains a failure; remote error body not reported',async()=>{
 const trace=[];const get=guardedReaderTransport(c,token,trace,async()=>new Response('private-token',{status:403}));assert.equal((await get(url,opts)).status,403);assert.deepEqual(trace,[{path:'/api/v1/accounts/414',status:403}]);
});
test('overlarge response is refused before returning to adapter',async()=>{
 const get=guardedReaderTransport(c,token,[],async()=>new Response('x'.repeat(2*1024*1024+1)));await assert.rejects(get(url,opts),/too large/);
});
test('invalid JSON does not leak the response and remains invalid for the real reader',async()=>{
 const trace=[];const get=guardedReaderTransport(c,token,trace,async()=>new Response('private-token',{headers:{'Content-Type':'application/json'}}));assert.equal(await (await get(url,opts)).text(),'private-token');assert.equal(trace[0].invalidJson,true);assert.doesNotMatch(JSON.stringify(trace),/private-token/);
});

test('administration diagnostics distinguish hidden membership without exposing raw data',async()=>{
 const trace=[];const get=guardedReaderTransport(c,token,trace,async(input)=>Response.json({data:input.pathname.endsWith('/about/user')?{id:'1'}:{id:'1',type:'user_groups',attributes:{in_use:true,can_see_members:false,members:[],title:'private-title'}}}));
 await get('http://localhost:18080/api/v1/about/user',opts);await get('http://localhost:18080/api/v1/user-groups/1',opts);
 assert.deepEqual(trace[1].administration,{typeMatches:true,idMatches:true,active:true,canSeeMembers:false,memberCount:0,markedSelfCount:0,matchingSelfCount:0,identityObserved:true,rolesAreStrings:null,hasTransactionRole:null});assert.doesNotMatch(JSON.stringify(trace),/private-title|synthetic-probe-token/);
});
test('administration diagnostics distinguish own identity and authorized role without reporting member values',async()=>{
 const trace=[];const get=guardedReaderTransport(c,token,trace,async(input)=>Response.json({data:input.pathname.endsWith('/about/user')?{id:'1'}:{id:'1',type:'user_groups',attributes:{in_use:true,can_see_members:true,members:[{user_id:'1',you:true,roles:['mng_trx'],user_email:'private@example.invalid'},{user_id:'987654321',you:false,roles:['private-role']}]}}}));
 await get('http://localhost:18080/api/v1/about/user',opts);await get('http://localhost:18080/api/v1/user-groups/1',opts);
 const a=trace[1].administration;assert.equal(a.memberCount,2);assert.equal(a.matchingSelfCount,1);assert.equal(a.hasTransactionRole,true);assert.equal(a.rolesAreStrings,true);assert.doesNotMatch(JSON.stringify(trace),/private@example|private-role|987654321|mng_trx/);
});

test('administration list probe reports only the expected administration metadata',async()=>{
 const trace=[];const get=guardedReaderTransport(c,token,trace,async(input)=>Response.json({data:input.pathname.endsWith('/about/user')?{id:'1'}:[{id:'1',type:'user_groups',attributes:{in_use:true,can_see_members:true,members:[{user_id:'1',you:true,roles:['mng_trx'],user_email:'private@example.invalid'}]}},{id:'999999',type:'user_groups',attributes:{in_use:false,title:'private-title'}}]}));
 await get('http://localhost:18080/api/v1/about/user',opts);await get('http://localhost:18080/api/v1/user-groups?page=1&limit=50',opts);
 assert.equal(trace[1].administrationMatches,1);assert.equal(trace[1].activeCount,1);assert.equal(trace[1].administration.hasTransactionRole,true);assert.doesNotMatch(JSON.stringify(trace),/private-|private@example|999999|mng_trx/);
});
