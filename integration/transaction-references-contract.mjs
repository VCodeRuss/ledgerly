// M2.2 discovery only. Invoke through the guarded disposable harness, never a personal backend.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { all, money } from './seed.mjs';
import { byJournal, assertPreserved } from './edit-preservation-contract.mjs';

export const referenceFields=['notes','internal_reference','external_id','external_url','interest_date','book_date','process_date','due_date','payment_date','invoice_date'];
const dates=referenceFields.filter(k=>k.endsWith('_date'));
const financial=['transaction_journal_id','type','date','amount','currency_code','foreign_amount','foreign_currency_code','source_id','destination_id','category_id','budget_id','bill_id','tags','reconciled'];
const selected=[...financial,'description',...referenceFields];
const ok=r=>r.status>=200&&r.status<300;
const pick=(row,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function fieldObservation(row,key,wanted){
  if(!Object.hasOwn(row,key))return 'missing';
  const got=row[key];
  if(wanted===null)return got===null||got===''?'cleared':'not cleared';
  if(got===wanted)return 'exact';
  if(dates.includes(key)&&typeof got==='string'&&typeof wanted==='string'){
    if(got.slice(0,10)!==wanted.slice(0,10))return 'different calendar day';
    return 'same calendar day; different representation';
  }
  return 'different value';
}
function values(prefix,phase){
  return {notes:`${prefix} ${phase} notes`,internal_reference:`${prefix} ${phase} ref`,external_id:`${prefix} ${phase} id`,external_url:`https://example.invalid/${encodeURIComponent(prefix)}/${phase}`,...Object.fromEntries(dates.map((key,i)=>[key,`2025-02-${String((phase==='initial'?3:13)+i).padStart(2,'0')}T12:34:56+08:00`]))};
}
export async function probeTransactionReferences(api,raw,{nonce=randomBytes(5).toString('hex'),log=console.log}={}){
  assert.match(nonce,/^[a-f0-9]{10}$/);
  const prefix=`Parity M22 ${nonce}`;
  const knownAccounts=new Set((await all(api,'accounts')).map(a=>a.id));
  const knownGroups=new Set((await all(api,'transactions')).map(a=>a.id));
  const emit=(label,data)=>log(`${label} ${JSON.stringify(data)}`);
  async function account(label,type){
    const name=`${prefix} ${label}`;
    const row=(await api('accounts','POST',{name,type,currency_code:'PHP',active:true,include_net_worth:false,...(type==='asset'?{account_role:'defaultAsset'}:{})}))?.data;
    assert.match(row?.id,/^[1-9]\d*$/);assert.ok(!knownAccounts.has(row.id),'Unexpected account ID');knownAccounts.add(row.id);
    const check=(await api(`accounts/${row.id}`))?.data;
    assert.equal(check?.id,row.id);assert.equal(check.attributes.name,name);assert.equal(check.attributes.type,type);return row.id;
  }
  const cash=await account('cash','asset'), peer=await account('peer','asset'),expense=await account('expense','expense'),revenue=await account('revenue','revenue');
  let incomplete=0,observations=0;
  for(const [type,source,dest,count] of [['withdrawal',cash,expense,2],['deposit',revenue,cash,1],['transfer',cash,peer,1]]){
    const label=`${prefix} ${type}`;
    const requested=Array.from({length:count},(_,i)=>values(`${label} ${i}`,'initial'));
    const desc=Array.from({length:count},(_,i)=>`${label} split ${i}`);
    const body={apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,...(count>1?{group_title:label}:{}),transactions:requested.map((fields,i)=>({type,date:'2025-02-02T12:00:00+08:00',description:desc[i],amount:i?'2.50':'1.25',currency_code:'PHP',source_id:source,destination_id:dest,...fields}))};
    const result=await raw('transactions','POST',body);
    emit('CREATE',{type,status:result.status});
    if(!ok(result)){incomplete++;continue;}
    const id=result.data?.data?.id;
    assert.match(id,/^[1-9]\d*$/);assert.ok(!knownGroups.has(id),'Unexpected created transaction ID');knownGroups.add(id);
    let identity, journalOrder;
    async function read(){
      const group=(await api(`transactions/${id}`))?.data;
      assert.equal(group?.id,id);const map=byJournal(group.attributes.transactions);assert.equal(map.size,count);
      if(count>1)assert.equal(group.attributes.group_title,label);
      for(const s of map.values()){
        assert.equal(s.type,type);assert.equal(s.currency_code,'PHP');assert.equal(s.date.slice(0,10),'2025-02-02');assert.equal(s.source_id,source);assert.equal(s.destination_id,dest);assert.ok(s.description.startsWith(label));
      }
      if(identity)assert.deepEqual([...map.keys()].sort(),identity);
      else { journalOrder=[...map.keys()]; identity=[...journalOrder].sort(); }
      return map;
    }
    let before=await read();
    const targets=desc.map(d=>[...before.values()].find(s=>s.description===d));
    assert.ok(targets.every(Boolean),'Missing synthetic split');
    assert.equal(new Set(targets.map(s=>s.transaction_journal_id)).size,count);
    for(let i=0;i<count;i++){
      const row=targets[i];money(row.amount,body.transactions[i].amount,'Created amount');emit('CREATE READBACK',{type,split:i,requested:requested[i],returned:pick(row,referenceFields),outcomes:Object.fromEntries(referenceFields.map(k=>[k,fieldObservation(row,k,requested[i][k])]))});observations+=referenceFields.length;
    }
    const target=targets[0].transaction_journal_id;
    async function patch(stage,changes){
      const payload={apply_rules:false,fire_webhooks:false,...(count>1?{group_title:label}:{}),transactions:journalOrder.map(j=>({transaction_journal_id:j,...(j===target?changes:{})}))};
      const result=await raw(`transactions/${id}`,'PUT',payload);
      const after=await read();
      // Check full selected sibling state and all non-targeted fields, including on rejected updates.
      for(const [j,old] of before){
        const keys=selected.filter(k=>!(ok(result)&&j===target&&Object.hasOwn(changes,k)));
        const row=after.get(j);
        const changed=keys.filter(k=>Object.hasOwn(row,k)!==Object.hasOwn(old,k)||!equal(row[k],old[k]));
        if(changed.length){emit('PRESERVATION FAILURE',{type,stage,target:j===target,status:result.status,changed,before:pick(old,changed),after:pick(row,changed)});throw Error('Unexpected change to an unrelated field; stopped remaining writes');}
        assertPreserved(old,row,keys);
      }
      const row=after.get(target);
      const outcomes=Object.fromEntries(Object.entries(changes).map(([k,v])=>[k,fieldObservation(row,k,v)]));
      emit('UPDATE READBACK',{type,stage,status:result.status,requested:changes,returned:pick(row,Object.keys(changes)),outcomes,preserved:true,...(!ok(result)?{validationKeys:Object.keys(result.data?.errors??{}).filter(k=>/^[a-zA-Z0-9_.-]{1,100}$/.test(k)).slice(0,30)}:{})});
      observations+=Object.keys(changes).length;before=after;
      if(!ok(result))incomplete++;
      return ok(result);
    }
    await patch('unrelated description edit',{description:desc[0]+' renamed'});
    await patch('replace references',values(`${label} 0`,'updated'));
    // Isolate nullable-field behavior instead of hiding which key caused a rejection.
    for(const key of referenceFields)await patch(`clear ${key}`,{[key]:null});
  }
  emit('M2.2 observations',{observations,rejectedOperations:incomplete,meaning:'Read-back outcomes are evidence, not an acceptance pass. Review missing, different or uncleared values before enabling writes.'});
  return {observations,incomplete};
}
