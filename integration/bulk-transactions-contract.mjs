// Discovery only. Invoke through the owned, pinned disposable harness.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { collectProbeList } from './transaction-links-contract.mjs';
import { byJournal } from './edit-preservation-contract.mjs';
import { cents } from './seed.mjs';
const ok=r=>r.status>=200&&r.status<300;
const idOf=row=>{assert.match(row?.id??'',/^[1-9]\d*$/,'Missing resource ID');return row.id;};
const fields=['type','date','order','description','amount','currency_code','currency_id','foreign_amount','foreign_currency_code','foreign_currency_id','source_id','destination_id','category_id','budget_id','bill_id','tags','notes','internal_reference','external_id','external_url','interest_date','book_date','process_date','due_date','payment_date','invoice_date','reconciled'];
const errorKeys=r=>Object.keys(r.data?.errors??{}).filter(k=>/^[a-zA-Z0-9_.-]{1,100}$/.test(k)).slice(0,30);
export function bulkMovePath(source,target,owned){
  for(const id of [source,target])assert.ok(typeof id==='string'&&/^[1-9]\d*$/.test(id)&&Number.isSafeInteger(Number(id))&&owned.has(id),'Refusing non-probe or invalid account ID');
  assert.notEqual(source,target,'Refusing same account');
  const json=JSON.stringify({where:{account_id:Number(source)},update:{account_id:Number(target)}});
  assert.ok(json.length<=255,'Query exceeds pinned limit');
  return `data/bulk/transactions?${new URLSearchParams({query:json})}`;
}
export function snapshotGroups(rows){
  const out=new Map(),groups=new Set();
  for(const row of rows){const group=idOf(row);assert.ok(!groups.has(group),'Duplicate group');groups.add(group);
    for(const [id,s] of byJournal(row.attributes?.transactions)){assert.ok(!out.has(id),'Duplicate journal');out.set(id,{group,title:row.attributes.group_title,...Object.fromEntries(fields.filter(k=>Object.hasOwn(s,k)).map(k=>[k,s[k]]))});}}
  return out;
}
export function previewMove(snapshot,source,target,ownedJournals,expectedCount){
  const affected=[];
  for(const [id,s] of snapshot){if(s.source_id!==source&&s.destination_id!==source)continue;
    assert.ok(ownedJournals.has(id),'Unexpected affected journal; refusing move');
    assert.equal(s.type,'withdrawal','Unexpected affected type');
    assert.equal(s.destination_id,source,'Unexpected source account direction');
    assert.notEqual(s.source_id,target,'Move could collapse journal');
    assert.equal(s.reconciled,false,'Reconciled or missing protection flag');
    affected.push(id);
  }
  assert.equal(affected.length,expectedCount,'Incomplete affected set');return affected;
}
export function assessMove(before,after,affected,target){
  const selected=new Set(affected);let missing=0,unexpected=0,changedFields=0,moved=0;
  for(const [id,s] of before){const a=after.get(id);if(!a){missing++;continue;}
    const expected=selected.has(id)?{...s,destination_id:target}:s;
    if(selected.has(id)&&a.destination_id===target)moved++;
    for(const key of new Set([...Object.keys(expected),...Object.keys(a)]))if(JSON.stringify(expected[key])!==JSON.stringify(a[key]))changedFields++;
  }
  for(const id of after.keys())if(!before.has(id))unexpected++;
  return {expectedMoves:selected.size,moved,missing,unexpected,changedFields,matches:!missing&&!unexpected&&!changedFields&&moved===selected.size};
}
export async function probeBulkTransactions(api,raw,{nonce=randomBytes(5).toString('hex'),log=console.log}={}){
  assert.match(nonce,/^[a-f0-9]{10}$/);const prefix=`Parity M25 ${nonce}`;
  const emit=(label,value)=>log(`${label} ${JSON.stringify(value)}`);
  // Require explicit stable totals, even though the reused helper tolerates absent totals.
  async function list(path){let complete=false;const r=await collectProbeList(raw,path,x=>{emit('PAGINATION',x);if(Object.hasOwn(x,'countBasis'))complete=['rows','journals'].includes(x.countBasis);});assert.ok(r.rows&&complete,`Incomplete ${path} collection`);return r.rows;}
  const existingAccounts=new Set((await list('accounts')).map(idOf));
  const original=snapshotGroups(await list('transactions'));
  const existingGroups=new Set([...original.values()].map(s=>s.group));
  const owned=new Set(),ownedJournals=new Set();
  async function create(resource,body,label){const r=await raw(resource,'POST',body);emit('CREATE',{resource,label,status:r.status,validationKeys:errorKeys(r)});assert.ok(ok(r),`Synthetic ${label} HTTP ${r.status}`);const id=idOf(r.data?.data);const seen=resource==='accounts'?existingAccounts:existingGroups;assert.ok(!seen.has(id),'Reused resource ID');seen.add(id);const row=(await api(`${resource}/${id}`))?.data;assert.equal(idOf(row),id);return row;}
  async function account(label,type){const name=`${prefix} ${label}`,asset=type==='asset';const row=await create('accounts',{name,type,active:true,include_net_worth:false,...(asset?{currency_code:'PHP',account_role:'defaultAsset',opening_balance:'1000.00',opening_balance_date:'2025-06-01T12:00:00+08:00'}:{})},label);assert.equal(row.attributes.name,name);assert.equal(row.attributes.type,type);if(asset)assert.equal(row.attributes.currency_code,'PHP');owned.add(row.id);return row.id;}
  const cash=await account('cash','asset'),source=await account('original expense','expense'),target=await account('replacement expense','expense'),control=await account('other expense','expense');
  const date='2025-06-15T12:00:00+08:00';
  async function expense(label,destinations,amounts){const title=`${prefix} ${label}`;const transactions=destinations.map((destination_id,i)=>({type:'withdrawal',date,amount:amounts[i],currency_code:'PHP',source_id:cash,destination_id,description:`${title} split ${i}`,notes:`${title} notes ${i}`,internal_reference:`${title} ref ${i}`,tags:[`${prefix} tag`],category_name:`${prefix} category`}));const row=await create('transactions',{apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,...(transactions.length>1?{group_title:title}:{}),transactions},label);const journals=byJournal(row.attributes.transactions);assert.equal(journals.size,transactions.length);for(const [id,s] of journals){assert.ok(!original.has(id)&&!ownedJournals.has(id),'Reused journal');const expected=transactions.find(t=>t.description===s.description);assert.ok(expected,'Unrecognized split');assert.equal(s.source_id,cash);assert.equal(s.destination_id,expected.destination_id);assert.equal(s.currency_code,'PHP');assert.equal(cents(s.amount),cents(expected.amount));ownedJournals.add(id);}return row.id;}
  await expense('single A',[source],['10.00']);await expense('single B',[source],['20.00']);const splitGroup=await expense('split',[source,control],['30.00','5.00']);await expense('destination control',[target],['7.00']);
  async function balance(){const row=(await api(`accounts/${cash}?date=2025-06-30`))?.data;assert.equal(idOf(row),cash);assert.equal(row.attributes.currency_code,'PHP');return row.attributes.current_balance;}
  const cashBefore=await balance();assert.equal(cents(cashBefore),92800n,'Synthetic cash balance differs');
  for(const [id,label] of [[source,'original expense'],[target,'replacement expense']]){const row=(await api(`accounts/${id}`))?.data;assert.equal(idOf(row),id);assert.equal(row.attributes.name,`${prefix} ${label}`);assert.equal(row.attributes.type,'expense');}
  const before=snapshotGroups(await list('transactions'));
  const affected=previewMove(before,source,target,ownedJournals,3);
  emit('PREVIEW',{affected:affected.map(id=>({journal:id,group:before.get(id).group,amount:before.get(id).amount,currency:before.get(id).currency_code})),otherSyntheticJournals:ownedJournals.size-affected.length});
  const path=bulkMovePath(source,target,owned);
  emit('QUERY',{jsonLength:new URLSearchParams(path.split('?')[1]).get('query').length,encodedPathLength:path.length});
  const result=await raw(path,'POST');emit('BULK RESPONSE',{status:result.status,validationKeys:errorKeys(result)});
  const after=snapshotGroups(await list('transactions')),cashAfter=await balance();
  const comparison=assessMove(before,after,affected,target);const balanceMatches=cents(cashBefore)===cents(cashAfter);
  emit('BULK READBACK',{...comparison,cashBefore,cashAfter,balanceMatches});
  // The native move does not establish the narrower PUT contract used by Ledgerly.
  // Reassign only the newly created split group via the exact production body.
  let selectedStatus=0,selectedMatches=false;
  if(comparison.matches&&balanceMatches&&result.status===204){
    const row=(await api(`transactions/${splitGroup}`))?.data;assert.equal(idOf(row),splitGroup);
    const journals=[...byJournal(row.attributes.transactions)];assert.equal(journals.length,2);
    for(const [id,s] of journals){assert.ok(ownedJournals.has(id));assert.equal(s.type,'withdrawal');assert.equal(s.reconciled,false);assert.equal(s.source_id,cash);assert.ok([target,control].includes(s.destination_id));assert.ok(s.foreign_amount==null);}
    assert.ok(row.attributes.group_title);
    const body={apply_rules:false,fire_webhooks:false,group_title:row.attributes.group_title,transactions:journals.map(([id,s])=>({transaction_journal_id:id,source_id:s.source_id,destination_id:source}))};
    const selected=await raw(`transactions/${splitGroup}`,'PUT',body);selectedStatus=selected.status;
    const final=snapshotGroups(await list('transactions')),finalCash=await balance();
    const selectedComparison=assessMove(after,final,journals.map(([id])=>id),source);
    selectedMatches=selectedComparison.matches&&cents(finalCash)===cents(cashAfter);
    emit('SELECTED PUT READBACK',{status:selectedStatus,...selectedComparison,balanceMatches:cents(finalCash)===cents(cashAfter),validationKeys:errorKeys(selected)});
  }
  const incomplete=(result.status===204?0:1)+(selectedStatus===200?0:1),mismatches=(comparison.matches&&balanceMatches?0:1)+(selectedMatches?0:1);
  emit('M2.5 observations',{incomplete,mismatches,meaning:'Native move and selected group PUT tested only with synthetic ordinary expenses. No native bulk permission granted; no atomicity, concurrency or collision-deletion test.'});
  return {incomplete,mismatches};
}
