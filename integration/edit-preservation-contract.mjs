// Called only by the guarded disposable harness after identity and ownership checks.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { all } from './seed.mjs';

/** Compare exact read-back values, distinguishing an omitted field from null. */
export function assertPreserved(before, after, keys) {
  for (const key of keys) {
    assert.equal(Object.hasOwn(after,key),Object.hasOwn(before,key),`Presence changed: ${key}`);
    assert.ok(JSON.stringify(after[key])===JSON.stringify(before[key]),`Value changed: ${key}`);
  }
}
export function byJournal(rows) {
  assert.ok(Array.isArray(rows)&&rows.length>0,'Missing transaction splits');
  const map=new Map();
  for(const row of rows){const id=row.transaction_journal_id;assert.ok(typeof id==='string'&&/^[1-9]\d*$/.test(id)&&!map.has(id),'Ambiguous journal identity');map.set(id,row);}
  return map;
}
export async function probeEditPreservation(api,raw,{nonce=randomBytes(5).toString('hex'),log=console.log}={}) {
  assert.match(nonce,/^[a-f0-9]{10}$/);
  const prefix=`Parity P3 ${nonce} `;
  const existing=new Map();
  for(const resource of ['accounts','transactions','bills'])existing.set(resource,new Set((await all(api,resource)).map(x=>x.id)));
  async function create(resource,body){
    const row=(await api(resource,'POST',body))?.data;
    assert.ok(typeof row?.id==='string'&&/^[1-9]\d*$/.test(row.id)&&!existing.get(resource).has(row.id),'Unexpected created ID');
    existing.get(resource).add(row.id);return row.id;
  }
  async function read(resource,id){const row=(await api(`${resource}/${id}`)).data;assert.equal(row.id,id);return row.attributes;}
  const cash=await create('accounts',{name:prefix+'cash',type:'asset',account_role:'defaultAsset',currency_code:'PHP',active:true,include_net_worth:false});
  const expense=await create('accounts',{name:prefix+'expense',type:'expense',currency_code:'PHP',active:true,include_net_worth:false});
  const stamp='2025-02-02T12:00:00+08:00';
  const title=prefix+'split';
  const tx=await create('transactions',{apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,group_title:title,transactions:['A','B'].map((name,i)=>({type:'withdrawal',date:stamp,description:prefix+name,amount:i?'2.50':'1.25',currency_code:'PHP',source_id:cash,destination_id:expense,notes:prefix+'notes '+name,external_id:prefix+'external '+name,internal_reference:prefix+'reference '+name,tags:[prefix+'tag']}))});
  const getTx=async()=>{const a=await read('transactions',tx);assert.equal(a.group_title,title);const map=byJournal(a.transactions);assert.equal(map.size,2);for(const s of map.values()){assert.equal(s.source_id,cash);assert.equal(s.destination_id,expense);assert.ok(s.description.startsWith(prefix));}return map;};
  const before=await getTx();
  const first=[...before.values()].find(s=>s.description===prefix+'A');
  assert.ok(first&&first.notes===prefix+'notes A'&&first.external_id===prefix+'external A'&&first.internal_reference===prefix+'reference A','Synthetic metadata was not stored');
  const fields=['type','date','amount','currency_code','foreign_amount','foreign_currency_code','source_id','destination_id','category_id','budget_id','bill_id','tags','notes','external_id','internal_reference','reconciled'];
  const patch={group_title:title,apply_rules:false,fire_webhooks:false,transactions:[...before.keys()].map(id=>({transaction_journal_id:id,...(id===first.transaction_journal_id?{description:prefix+'A renamed'}:{})}))};
  await api(`transactions/${tx}`,'PUT',patch);
  const after=await getTx();assert.deepEqual([...after.keys()].sort(),[...before.keys()].sort());
  for(const [id,s] of before){assertPreserved(s,after.get(id),fields);assert.equal(after.get(id).description,id===first.transaction_journal_id?prefix+'A renamed':s.description);}
  log('PASS: split description edit preserves journal IDs and unrelated metadata');
  const clear={...patch,transactions:patch.transactions.map(s=>({transaction_journal_id:s.transaction_journal_id,...(s.transaction_journal_id===first.transaction_journal_id?{notes:null}:{})}))};
  await api(`transactions/${tx}`,'PUT',clear);const cleared=await getTx();assert.deepEqual([...cleared.keys()].sort(),[...after.keys()].sort());
  for(const [id,s] of after){assertPreserved(s,cleared.get(id),[...fields.filter(k=>k!=='notes'||id!==first.transaction_journal_id),'description']);}
  assert.ok(cleared.get(first.transaction_journal_id).notes==null||cleared.get(first.transaction_journal_id).notes==='','Explicit notes clear not reflected');
  log('PASS: explicit notes clear preserves all other selected fields');
  const invalid={...patch,transactions:patch.transactions.map(s=>({transaction_journal_id:s.transaction_journal_id,...(s.transaction_journal_id===first.transaction_journal_id?{amount:'not-a-decimal'}:{})}))};
  const rejected=await raw(`transactions/${tx}`,'PUT',invalid);assert.ok(rejected.status>=400&&rejected.status<500,'Expected rejected invalid update');
  const final=await getTx();assert.deepEqual([...final.keys()].sort(),[...cleared.keys()].sort());for(const [id,s] of cleared)assertPreserved(s,final.get(id),[...fields,'description']);
  log('PASS: rejected transaction update preserves selected fields');
  const bill=await create('bills',{name:prefix+'bill',currency_code:'PHP',amount_min:'1.00',amount_max:'2.00',date:stamp,repeat_freq:'monthly',skip:0,active:false,notes:prefix+'bill notes'});
  const b=await read('bills',bill);assert.equal(b.name,prefix+'bill');assert.equal(b.currency_code,'PHP');
  await api(`bills/${bill}`,'PUT',{name:prefix+'bill renamed',amount_min:b.amount_min,amount_max:b.amount_max,date:b.date,repeat_freq:b.repeat_freq,skip:b.skip,active:b.active,notes:b.notes});
  const a=await read('bills',bill);assert.equal(a.name,prefix+'bill renamed');assertPreserved(b,a,['currency_code','amount_min','amount_max','date','repeat_freq','skip','active','notes','end_date','extension_date','object_group_id']);
  log('PASS: subscription rename preserves selected fields without sending currency');
  return 4;
}
