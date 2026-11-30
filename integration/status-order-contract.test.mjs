import test from 'node:test';
import assert from 'node:assert/strict';
import {probeStatusOrder} from './status-order-contract.mjs';
const options={nonce:'abcdef1234',log:()=>{}};
function fake({ignoreOrder=false,ignoreFilter=false,corrupt=false,reorderOther=false}={}){
 const accounts=new Map([['1',{name:'Existing fixture',active:true,order:3}]]),calls=[];
 const api=async(path,method='GET',body)=>{
   calls.push({path,method,body});
   if(path==='accounts'&&method==='POST'){
     const id=String(accounts.size+1);accounts.set(id,{order:accounts.size,...body,current_balance:body.opening_balance??'0'});return {data:{id}};
   }
   if(path.startsWith('accounts?')){
     const q=new URLSearchParams(path.split('?')[1]);const active=q.get('active');
     return {data:[...accounts].filter(([,a])=>ignoreFilter||active===null||String(a.active)===active).map(([id,attributes])=>({id,attributes:{...attributes}})),meta:{pagination:{total_pages:1}}};
   }
   const id=path.split('/')[1];assert.ok(accounts.has(id)&&id!=='1');
   if(method==='PUT'){
      const old=accounts.get(id),next={...old,...body};
      if(ignoreOrder)next.order=old.order;
      if(corrupt)next.notes='changed';
      if(reorderOther)accounts.get('1').order=4;
      accounts.set(id,next);
   }
   return {data:{id,attributes:{...accounts.get(id)}}};
 };return {api,calls};
}
test('all supported status and order writes are verified on new IDs only',async()=>{
 const {api,calls}=fake(),r=await probeStatusOrder(api,options);
 assert.equal(r.created,5);assert.equal(r.passed,r.results.length);assert.equal(r.results.length,19);
 assert.ok(calls.every(c=>c.method!=='DELETE'&&!(c.method==='PUT'&&c.path==='accounts/1')));
});
test('ignored native order is detected',async()=>{const r=await probeStatusOrder(fake({ignoreOrder:true}).api,options);assert.ok(r.results.some(x=>x.issues.includes('requested order did not round-trip')));});
test('ignored active filter is detected',async()=>{const r=await probeStatusOrder(fake({ignoreFilter:true}).api,options);assert.ok(r.results.some(x=>x.issues.includes('present in opposite status filter')));});
test('unrelated metadata corruption is detected',async()=>{const r=await probeStatusOrder(fake({corrupt:true}).api,options);assert.ok(r.results.some(x=>x.issues.includes('unrelated field changed: notes')));});
test('backend side effects on pre-existing order are detected',async()=>{const r=await probeStatusOrder(fake({reorderOther:true}).api,options);assert.ok(r.results.some(x=>x.label==='Pre-existing account order preservation'&&x.issues.length));});
test('invalid nonce refuses all requests',async()=>{await assert.rejects(probeStatusOrder(()=>{throw Error('unexpected API call');},{...options,nonce:'invalid'}),/Invalid probe identifier/);});
