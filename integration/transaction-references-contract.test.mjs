import test from 'node:test';
import assert from 'node:assert/strict';
import { fieldObservation, referenceFields, probeTransactionReferences } from './transaction-references-contract.mjs';

function mock({rejectClear=false,ignoreClear=false,alterSibling=false,reuseId=false,rejectCreate=false,requireSplitTitle=true}={}){
  const accounts=new Map([['1',{id:'1',attributes:{name:'Original',type:'asset'}}]]);
  const groups=new Map([['2',{id:'2',attributes:{transactions:[]}}]]);
  const writes=[], logs=[];let next=10,journal=100;
  async function api(path,method='GET',body){
    const [route,query]=path.split('?');
    const [resource,id]=route.split('/');
    const map=resource==='accounts'?accounts:groups;
    if(method==='GET'&&query)return {data:[...map.values()],meta:{pagination:{total_pages:1}}};
    if(method==='GET')return {data:structuredClone(map.get(id))};
    assert.equal(resource,'accounts');assert.equal(method,'POST');
    const created={id:String(next++),attributes:structuredClone(body)};map.set(created.id,created);return {data:created};
  }
  async function raw(path,method,body){
    writes.push({path,method,body:structuredClone(body)});
    assert.equal(body.apply_rules,false);assert.equal(body.fire_webhooks,false);
    if(method==='POST'){
      if(rejectCreate)return {status:422,data:null};
      const id=reuseId?'2':String(next++);
      if(reuseId)return {status:200,data:{data:{id}}};
      const group={id,attributes:{group_title:body.group_title,transactions:body.transactions.map(s=>({...s,transaction_journal_id:String(journal++),reconciled:false}))}};
      groups.set(id,group);return {status:200,data:{data:{id}}};
    }
    const id=path.split('/')[1],g=groups.get(id);
    assert.ok(g&&id!=='2');
    if(requireSplitTitle&&g.attributes.transactions.length>1&&body.group_title!==g.attributes.group_title)return {status:422,data:{errors:{group_title:['Required']}}};
    assert.deepEqual(body.transactions.map(s=>s.transaction_journal_id),g.attributes.transactions.map(s=>s.transaction_journal_id));
    if(rejectClear&&body.transactions.some(s=>s.external_url===null))return {status:422,data:{errors:{'transactions.0.external_url':['Synthetic rejection']}}};
    for(const patch of body.transactions){
      const s=g.attributes.transactions.find(x=>x.transaction_journal_id===patch.transaction_journal_id);assert.ok(s);
      for(const [k,v] of Object.entries(patch))if(!(ignoreClear&&k==='notes'&&v===null))s[k]=v;
    }
    if(alterSibling&&g.attributes.transactions.length===2)g.attributes.transactions[1].amount='99.00';
    return {status:200,data:{data:g}};
  }
  return {writes,logs,run:()=>probeTransactionReferences(api,raw,{nonce:'1234567890',log:s=>logs.push(s)})};
}
test('field observations distinguish omitted, null, ignored clear, changed day and normalized timestamp',()=>{
  assert.equal(fieldObservation({},'notes',null),'missing');
  assert.equal(fieldObservation({notes:null},'notes',null),'cleared');
  assert.equal(fieldObservation({notes:'old'},'notes',null),'not cleared');
  assert.equal(fieldObservation({book_date:'2025-02-03T00:00:00+08:00'},'book_date','2025-02-03T12:34:56+08:00'),'same calendar day; different representation');
  assert.equal(fieldObservation({book_date:'2025-02-04'},'book_date','2025-02-03T12:34:56+08:00'),'different calendar day');
});
test('all three ordinary types, ten fields, two split identities and isolated clears are exercised',async()=>{
  const m=mock();assert.deepEqual(await m.run(),{observations:103,incomplete:0});
  assert.equal(m.writes.length,39);
  const creates=m.writes.filter(w=>w.method==='POST');assert.deepEqual(creates.map(w=>w.body.transactions[0].type),['withdrawal','deposit','transfer']);
  assert.equal(creates[0].body.transactions.length,2);
  for(const w of creates)for(const s of w.body.transactions)assert.ok(referenceFields.every(k=>Object.hasOwn(s,k)));
  assert.equal(m.logs.filter(s=>s.startsWith('UPDATE READBACK')).length,36);
  assert.equal(m.logs.filter(s=>s.includes('"preserved":true')).length,36);
});
test('rejected clear is reported without pretending it passed',async()=>{
  const m=mock({rejectClear:true});const r=await m.run();assert.equal(r.incomplete,3);assert.equal(m.logs.filter(s=>s.includes('"status":422')).length,3);assert.equal(m.logs.filter(s=>s.includes('"validationKeys":["transactions.0.external_url"]')).length,3);
});
test('silently ignored clear is distinguishable from a successful clear',async()=>{
  const m=mock({ignoreClear:true});await m.run();assert.equal(m.logs.filter(s=>s.includes('"notes":"not cleared"')).length,3);
});
test('unrelated sibling mutation stops further writes',async()=>{
  const m=mock({alterSibling:true});await assert.rejects(m.run(),/Unexpected change/);assert.equal(m.writes.length,2);assert.ok(m.logs.some(s=>s.startsWith('PRESERVATION FAILURE')));
});
test('unexpected existing transaction identity stops before update',async()=>{
  const m=mock({reuseId:true});await assert.rejects(m.run(),/Unexpected created transaction ID/);assert.equal(m.writes.length,1);
});
test('rejected creation reports incomplete and makes no updates',async()=>{
  const m=mock({rejectCreate:true});assert.deepEqual(await m.run(),{observations:0,incomplete:3});assert.equal(m.writes.length,3);
});

test('split updates preserve group title and journal ordering',async()=>{
  const m=mock();await m.run();
  const creates=m.writes.filter(w=>w.method==='POST');
  const updates=m.writes.filter(w=>w.method==='PUT'&&w.body.transactions.length===2);
  assert.equal(updates.length,12);
  for(const w of updates)assert.equal(w.body.group_title,creates[0].body.group_title);
});
