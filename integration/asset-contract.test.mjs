import test from 'node:test';
import assert from 'node:assert/strict';
import { probeAssetContract } from './asset-contract.mjs';
function syntheticApi({corrupt = false, rejectNull = false}={}) {
  const accounts=new Map();
  const calls=[];
  const api=async(path,method='GET',body)=>{
    calls.push({path,method,body});
    if(path==='accounts'&&method==='POST'){
      const id=String(accounts.size+1);
      accounts.set(id,{...body,current_balance:'12.34000000'});
      return {data:{id}};
    }
    const id=path.split('/')[1];
    assert.ok(accounts.has(id),'Only newly created probe IDs may be used');
    if(method==='PUT'){
      if(rejectNull&&Object.values(body).includes(null))throw new Error('PUT accounts: HTTP 422');
      const previous=accounts.get(id);
      const next={...previous,...body};
      if(corrupt&&body.name.endsWith('renamed'))next.notes=null;
      accounts.set(id,next);
    }
    return {data:{id,attributes:{...accounts.get(id)}}};
  };
  return {api,calls,accounts};
}
const options={nonce:'abcdef1234',log:()=>{}};
test('all asset probes complete and only new synthetic accounts are written',async()=>{
  const {api,calls,accounts}=syntheticApi();
  const r=await probeAssetContract(api,options);
  assert.equal(r.passed,r.results.length);
  assert.equal(r.created,6);
  assert.ok(calls.every(c=>c.method!=='DELETE'));
  assert.ok([...accounts.values()].every(a=>a.name.startsWith('Parity M11 abcdef1234 ')));
  assert.ok(calls.filter(c=>c.method==='PUT').every(c=>!('type' in c.body)&&!('opening_balance' in c.body)&&!('currency_code' in c.body)));
});
test('unrelated field corruption is detected on reload',async()=>{
  const {api}=syntheticApi({corrupt:true});
  const r=await probeAssetContract(api,options);
  assert.ok(r.results.some(x=>x.label==='Rename without losing metadata'&&x.issues.includes('unrelated field changed: notes')));
  assert.ok(r.passed<r.results.length);
});
test('null rejection is recorded and empty-string clearing is attempted',async()=>{
  const {api,calls}=syntheticApi({rejectNull:true});
  const r=await probeAssetContract(api,options);
  assert.ok(r.results.some(x=>x.label==='Clear iban with null'&&x.issues.includes('HTTP 422')));
  assert.ok(calls.some(x=>x.method==='PUT'&&x.body.iban===''));
});
test('invalid nonce is rejected before any request',async()=>{
  let called=false;
  await assert.rejects(()=>probeAssetContract(async()=>{called=true;},{...options,nonce:'invalid'}));
  assert.equal(called,false);
});
