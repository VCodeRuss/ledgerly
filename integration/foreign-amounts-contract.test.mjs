import test from 'node:test';
import assert from 'node:assert/strict';
import { amountOutcome,balanceDelta,preservationDifferences,probeForeignAmounts } from './foreign-amounts-contract.mjs';
import { cents } from './seed.mjs';
function mock({rejectClear=false,ignoreClear=false,alterSibling=false,reuseId=false,rejectLiabilities=false,badBalance=false}={}){
  const accounts=new Map([['1',{id:'1',attributes:{name:'existing',type:'asset',currency_code:'PHP'}}]]), groups=new Map([['2',{id:'2',attributes:{transactions:[]}}]]);
  const writes=[],logs=[];let next=10,journal=100;
  function readAccount(id){
    const row=structuredClone(accounts.get(id)),a=row.attributes;
    if(['asset','liabilities'].includes(a.type)){
      let balance=cents(a.opening_balance??'0');if(a.liability_direction==='debit')balance=-balance;
      for(const g of groups.values())for(const s of g.attributes.transactions){if(s.source_id!==id&&s.destination_id!==id)continue;
        const value=s.currency_code===a.currency_code?s.amount:s.foreign_amount;balance+=cents(value)*(s.source_id===id?-1n:1n);
      }
      if(badBalance&&[...groups.values()].some(g=>g.id!=='2'))balance+=1n;
      const abs=balance<0n?-balance:balance;a.current_balance=`${balance<0n?'-':''}${abs/100n}.${String(abs%100n).padStart(2,'0')}`;a.current_balance_date='2025-06-30T23:59:59+08:00';
    }return row;
  }
  async function api(path){
    const [route,q]=path.split('?');const [res,id]=route.split('/');
    if(res==='currencies')return {data:['PHP','USD'].map(code=>({attributes:{code,enabled:true,decimal_places:2}})),meta:{pagination:{total_pages:1}}};
    const map=res==='accounts'?accounts:groups;
    if(!id&&q)return {data:[...map.values()],meta:{pagination:{total_pages:1}}};
    return {data:res==='accounts'?readAccount(id):structuredClone(map.get(id))};
  }
  async function raw(path,method='GET',body){
    if(method==='GET'){assert.equal(path,'preferences/convert_to_primary');return {status:200,data:{data:{attributes:{data:false}}}};}
    writes.push({path,method,body:structuredClone(body)});
    if(path==='accounts'){
      const row={id:String(next++),attributes:{...structuredClone(body),type:body.type==='liability'?'liabilities':body.type}};accounts.set(row.id,row);return {status:200,data:{data:row}};
    }
    assert.equal(body.apply_rules,false);assert.equal(body.fire_webhooks,false);
    if(method==='POST'){
      if(rejectLiabilities&&body.transactions.some(s=>[s.source_id,s.destination_id].some(id=>accounts.get(id).attributes.type==='liabilities')))return {status:422,data:{errors:{'transactions.0.foreign_amount':['Rejected']}}};
      const id=reuseId?'2':String(next++);if(reuseId)return {status:200,data:{data:{id}}};
      const g={id,attributes:{group_title:body.group_title,transactions:body.transactions.map(s=>({foreign_amount:null,foreign_currency_code:null,...structuredClone(s),transaction_journal_id:String(journal++),reconciled:false}))}};groups.set(id,g);return {status:200,data:{data:g}};
    }
    const id=path.split('/')[1];assert.notEqual(id,'2');const g=groups.get(id);assert.ok(g);
    if(g.attributes.transactions.length>1)assert.equal(body.group_title,g.attributes.group_title);
    assert.deepEqual(body.transactions.map(s=>s.transaction_journal_id),g.attributes.transactions.map(s=>s.transaction_journal_id));
    const clear=body.transactions.some(s=>s.foreign_amount===null);
    if(clear&&rejectClear)return {status:422,data:{errors:{'transactions.0.foreign_amount':['Rejected']}}};
    for(const patch of body.transactions){const s=g.attributes.transactions.find(t=>t.transaction_journal_id===patch.transaction_journal_id);for(const [k,v] of Object.entries(patch))if(!(clear&&ignoreClear&&k.startsWith('foreign_')))s[k]=v;}
    if(alterSibling&&g.attributes.transactions.length>1)g.attributes.transactions[1].notes='unexpected';
    return {status:200,data:{data:g}};
  }
  return {writes,logs,run:()=>probeForeignAmounts(api,raw,{nonce:'1234567890',log:s=>logs.push(s)})};
}
test('decimal outcomes compare string values without floating point; null differs from missing or zero',()=>{
  assert.equal(amountOutcome({amount:'1.250000'},'amount','1.25'),'exact decimal');assert.equal(amountOutcome({amount:1.25},'amount','1.25'),'different value');assert.equal(amountOutcome({foreign_amount:'1.251'},'foreign_amount','1.25'),'invalid decimal');assert.equal(amountOutcome({},'foreign_amount',null),'missing');assert.equal(amountOutcome({foreign_amount:'0'},'foreign_amount',null),'not cleared');assert.equal(amountOutcome({foreign_amount:null},'foreign_amount',null),'cleared');
});
test('signed balance differences are exact and reject currency changes',()=>{
  const b={currency_code:'USD',current_balance:'-100.00'};assert.equal(balanceDelta(b,{...b,current_balance:'-102.25'}),'-2.25');assert.throws(()=>balanceDelta(b,{...b,currency_code:'PHP'}),/currency changed/);
});
test('preservation distinguishes requested foreign currency changes from sibling and rejected edits',()=>{
  const before={foreign_currency_code:'USD',foreign_currency_id:'1',notes:'old'},after={...before,foreign_currency_code:'PHP',foreign_currency_id:'2'};
  assert.deepEqual(preservationDifferences(before,after,{foreign_currency_code:'PHP'},true),[]);assert.deepEqual(preservationDifferences(before,after,{foreign_currency_code:'PHP'},false),['foreign_currency_code','foreign_currency_id']);assert.deepEqual(preservationDifferences(before,{...before,notes:null},{},true),['notes']);
});
test('all twelve scenarios, both currency orientations, split edits, and liability deltas',async()=>{
  const m=mock();assert.deepEqual(await m.run(),{cases:12,incomplete:0,mismatches:0});
  const posts=m.writes.filter(w=>w.path==='transactions');assert.equal(posts.length,12);assert.equal(posts.filter(w=>w.body.transactions.length===2).length,2);
  assert.equal(m.logs.filter(s=>s.startsWith('UPDATE READBACK')).length,35);assert.ok(!m.writes.some(w=>w.path.startsWith('preferences')||w.path.startsWith('exchange-rates')));
});
test('rejected clears are reported and not retried',async()=>{const m=mock({rejectClear:true});const r=await m.run();assert.equal(r.incomplete,7);assert.equal(m.logs.filter(s=>s.includes('"stage":"restore foreign pair"')).length,0);});
test('ignored clears are counted as mismatches and not treated as success',async()=>{const m=mock({ignoreClear:true});const r=await m.run();assert.equal(r.incomplete,0);assert.equal(r.mismatches,14);assert.equal(m.logs.filter(s=>s.includes('"stage":"restore foreign pair"')).length,0);});
test('unexpected sibling changes stop further writes',async()=>{const m=mock({alterSibling:true});await assert.rejects(m.run(),/Unexpected change/);assert.ok(m.logs.some(s=>s.startsWith('PRESERVATION FAILURE')));});
test('unexpected group reuse stops before any PUT',async()=>{const m=mock({reuseId:true});await assert.rejects(m.run(),/Unexpected existing transaction ID/);assert.ok(!m.writes.some(w=>w.method==='PUT'));});
test('unsupported liability movements remain explicit observations',async()=>{const m=mock({rejectLiabilities:true});const r=await m.run();assert.equal(r.incomplete,4);assert.equal(r.mismatches,0);});
test('incorrect native balance movement is counted, not accepted as success',async()=>{const m=mock({badBalance:true});const r=await m.run();assert.ok(r.mismatches>0);});
