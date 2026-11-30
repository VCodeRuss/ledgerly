import test from 'node:test';
import assert from 'node:assert/strict';
import { probeLiabilityContract } from './liability-contract.mjs';
import { cents } from './seed.mjs';
const options={nonce:'abcdef1234',log:()=>{}};
function decimal(n){const sign=n<0n?'-':'';const v=n<0n?-n:n;return `${sign}${v/100n}.${String(v%100n).padStart(2,'0')}`;}
// This is an intentionally simplified simulation, not a claim about Firefly behavior.
function syntheticApi({corrupt=false, badBalance=false, reject=false, paddedAmount=false, wrongAmount=false}={}) {
  const accounts=new Map(), transactions=new Map(),calls=[];
  const api=async(path,method='GET',body)=>{
    calls.push({path,method,body});
    if(path==='accounts'&&method==='POST'){
      const id=String(accounts.size+1);
      const a={...body,type:body.liability_type??body.type,current_balance:body.type==='liability'&&body.liability_direction==='debit'?decimal(-cents(body.opening_balance)):body.opening_balance,debt_amount:body.type==='liability'?body.opening_balance:null};
      accounts.set(id,a);return {data:{id}};
    }
    if(path==='transactions'&&method==='POST'){
      if(reject)throw new Error('POST transactions: HTTP 422');
      const id=String(transactions.size+1);const [t]=body.transactions;
      assert.ok(accounts.has(t.source_id)&&accounts.has(t.destination_id));
      const from=accounts.get(t.source_id),to=accounts.get(t.destination_id);
      from.current_balance=decimal(cents(from.current_balance)-cents(t.amount));
      to.current_balance=decimal(cents(to.current_balance)+cents(t.amount)+(badBalance?1n:0n));
      transactions.set(id,{...t,amount:wrongAmount?"99.00":paddedAmount?t.amount+"0000000000":t.amount});return {data:{id}};
    }
    const [resource,id]=path.split('?')[0].split('/');
    if(resource==='transactions')return {data:{id,attributes:{transactions:[transactions.get(id)]}}};
    assert.ok(accounts.has(id),'Only new probe IDs permitted');
    if(method==='PUT'){
      const next={...accounts.get(id),...body};
      if(body.liability_type)next.type=body.liability_type;
      if(corrupt&&body.name.includes('renamed'))next.liability_direction=null;
      accounts.set(id,next);
    }
    return {data:{id,attributes:{...accounts.get(id)}}};
  };
  return {api,accounts,transactions,calls};
}
test('probe covers all six type/direction combinations and four single-record movements, writing only new synthetic IDs',async()=>{
  const {api,accounts,transactions,calls}=syntheticApi();
  const r=await probeLiabilityContract(api,options);
  assert.equal(r.passed,r.results.length);assert.equal(r.created,11);assert.equal(r.transactions,4);
  assert.ok([...accounts.values()].every(x=>x.name.startsWith('Parity M12 abcdef1234 ')));
  assert.ok(calls.every(x=>x.method!=='DELETE'));
  assert.ok(calls.filter(x=>x.method==='PUT').every(x=>!('type' in x.body)&&!('liability_direction' in x.body)&&!('currency_code' in x.body)));
  assert.ok(calls.filter(x=>x.path==='transactions'&&x.method==='POST').every(x=>x.body.apply_rules===false&&x.body.fire_webhooks===false&&x.body.error_if_duplicate_hash===true&&x.body.transactions.length===1));
  assert.deepEqual([...transactions.values()].map(x=>x.type),['deposit','withdrawal','withdrawal','deposit']);
});
test('direction loss on unrelated edit is detected',async()=>{
  const {api}=syntheticApi({corrupt:true});const r=await probeLiabilityContract(api,options);
  assert.ok(r.results.some(x=>x.label.startsWith('Rename')&&x.issues.includes('unrelated field changed: liability_direction')));
});
test('incorrect balance delta is flagged',async()=>{
  const {api}=syntheticApi({badBalance:true});const r=await probeLiabilityContract(api,options);
  assert.ok(r.results.some(x=>x.issues.some(y=>y.includes('balance delta mismatch'))));
});
test('unsupported transactions are reported without retrying or substituting a transfer',async()=>{
  const {api,calls}=syntheticApi({reject:true});const r=await probeLiabilityContract(api,options);
  assert.equal(r.results.filter(x=>x.issues.includes('HTTP 422')).length,4);
  assert.equal(calls.filter(x=>x.path==='transactions'&&x.method==='POST').length,4);
});
test('invalid run identifier rejected before any request',async()=>{
  let called=false;await assert.rejects(()=>probeLiabilityContract(async()=>{called=true;},{...options,nonce:'bad'}));assert.equal(called,false);
});

test('accepts equivalent decimal amount formatting but flags genuinely different amounts',async()=>{
  const good=await probeLiabilityContract(syntheticApi({paddedAmount:true}).api,options);
  assert.equal(good.passed,good.results.length);
  const bad=await probeLiabilityContract(syntheticApi({wrongAmount:true}).api,options);
  assert.equal(bad.results.filter(x=>x.issues.includes('not round-tripped: amount')).length,4);
});
