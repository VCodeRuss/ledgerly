// M3.0 stage 1: native UI observation only, through the owned disposable harness.
// The only API writes are ordinary fixture creation. No reconciliation PUT/POST/DELETE.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { cents } from './seed.mjs';
import { byJournal } from './edit-preservation-contract.mjs';
import { collectProbeList } from './transaction-links-contract.mjs';

export const statement = Object.freeze({start:'2025-06-01',end:'2025-06-30',before:'2025-06-29',after:'2025-07-01',depositDate:'2025-06-15T12:00:00+08:00',currency:'PHP',balance:'100.00',target:'110.00'});
const shortfallStatement=statement;
export const exactStatement=Object.freeze({...statement,target:statement.balance});
export const excessStatement=Object.freeze({...statement,target:'90.00'});
export const usdStatement=Object.freeze({...statement,currency:'USD',balance:'20.00',target:'22.00'});
const idOf=row=>{assert.ok(typeof row?.id==='string'&&/^[1-9]\d*$/.test(row.id),'Missing numeric resource ID');return row.id;};
const ok=r=>r.status>=200&&r.status<300;
const pick=(row,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(row??{},k)).map(k=>[k,row[k]]));
const fields=['transaction_journal_id','type','date','order','description','amount','currency_id','currency_code','foreign_amount','foreign_currency_id','foreign_currency_code','source_id','source_type','destination_id','destination_type','reconciled','notes','internal_reference','external_id','external_url','interest_date','book_date','process_date','due_date','payment_date','invoice_date','tags','category_id','budget_id','bill_id'];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function groupView(row){return {id:idOf(row),group_title:row.attributes.group_title??null,transactions:[...byJournal(row.attributes.transactions).values()].map(s=>pick(s,fields)).sort((a,b)=>a.transaction_journal_id.localeCompare(b.transaction_journal_id))};}
const touches=(group,id)=>group.transactions.some(s=>s.source_id===id||s.destination_id===id);
export function changedExisting(before,after){const actual=new Map(after.map(g=>[g.id,g]));return before.filter(g=>!same(g,actual.get(g.id))).map(g=>g.id);}
export function assertFreshResource(row,existing){const id=idOf(row);assert.ok(!existing.has(id),'Refusing reused resource ID');existing.add(id);return id;}

export async function probeNativeReconciliation(api,raw,{nonce=randomBytes(5).toString('hex'),log=console.log,confirmNative,guard,scenario='shortfall'}={}){
  assert.match(nonce,/^[a-f0-9]{10}$/);
  assert.equal(typeof confirmNative,'function','Native browser checkpoint required');
  assert.equal(typeof guard,'function','Disposable guard required');
  assert.ok(['shortfall','exact','excess','usd'].includes(scenario),'Unsupported native scenario');
  const exact=scenario==='exact';
  const excess=scenario==='excess',usd=scenario==='usd', correctionCheck=excess||usd, enhanced=exact||correctionCheck;
  const upper=scenario.toUpperCase();
  const statement=usd?usdStatement:exact?exactStatement:excess?excessStatement:shortfallStatement;
  const prefix=`Parity M30 ${nonce}`;
  const emit=(kind,value)=>log(`${kind} ${JSON.stringify(value)}`);
  async function list(path){let countBasis;
    const result=await collectProbeList(raw,path,v=>{if(Object.hasOwn(v,'countBasis'))countBasis=v.countBasis;});
    assert.ok(result.rows&&['rows','journals'].includes(countBasis),'Incomplete required list: '+path);return result.rows;
  }
  async function detail(resource,id,query=''){
    const row=(await api(`${resource}/${id}${query}`))?.data;assert.equal(idOf(row),id,'Read-back identity mismatch');return row;
  }
  const existingAccounts=await list('accounts');
  const existingGroups=(await list('transactions')).map(groupView);
  const originalAccountIds=new Set(existingAccounts.map(idOf));
  const accountIds=new Set(originalAccountIds),groupIds=new Set(existingGroups.map(g=>g.id));
  const journalIds=new Set(existingGroups.flatMap(g=>g.transactions.map(s=>s.transaction_journal_id)));
  const currencies=await list('currencies');
  assert.equal(currencies.filter(r=>r.attributes.code===statement.currency&&r.attributes.enabled===true&&r.attributes.decimal_places===2).length,1,'Expected enabled two-decimal statement currency');
  const primary=(await api('currencies/primary'))?.data?.attributes?.code;
  assert.ok(typeof primary==='string'&&/^[A-Za-z0-9_-]{3,51}$/.test(primary),'Primary currency unavailable');
  if(usd)assert.notEqual(primary,'USD','USD must be non-primary; do not modify currency preference');
  emit('CASE',{prefix,...statement,primaryCurrency:primary,nonPrimary:primary!==statement.currency});
  // Existing identity and version checks are re-run immediately before setup.
  await guard();
  async function create(resource,body,ids,label){
    assert.ok(resource==='accounts'||resource==='transactions');
    const r=await raw(resource,'POST',body);
    emit('SETUP CREATE',{resource,label,status:r.status,validationKeys:Object.keys(r.data?.errors??{}).filter(k=>/^[A-Za-z0-9_.-]{1,100}$/.test(k)).slice(0,30)});
    assert.ok(ok(r),'Synthetic setup rejected; stop without retry');
    const id=assertFreshResource(r.data?.data,ids);return detail(resource,id);
  }
  async function account(label,type){
    const name=`${prefix} ${label}`;
    const row=await create('accounts',{name,type,active:true,...(type==='asset'?{account_role:'defaultAsset',currency_code:statement.currency,virtual_balance:'0.00',include_net_worth:false}:{})},accountIds,label);
    assert.ok(row.attributes.name===name&&row.attributes.type===type,'Synthetic account read-back mismatch');
    if(type==='asset')assert.ok(row.attributes.currency_code===statement.currency&&cents(row.attributes.virtual_balance)===0n,'Asset currency or virtual balance mismatch');
    return {id:row.id,name};
  }
  const revenue=await account('revenue','revenue'),native=await account(usd?'native USD':exact?'native exact':excess?'native excess':'native shortfall','asset'),twin=await account('API twin untouched','asset');
  async function deposit(asset,label){
    const description=`${prefix} ${label}`;
    const row=await create('transactions',{apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,transactions:[{type:'deposit',date:statement.depositDate,amount:statement.balance,currency_code:statement.currency,description,source_id:revenue.id,destination_id:asset.id,reconciled:false,notes:`${prefix} notes ${label}`}]},groupIds,label);
    const group=groupView(row);assert.equal(group.transactions.length,1,'Unexpected deposit split count');const s=group.transactions[0];
    assert.ok(!journalIds.has(s.transaction_journal_id),'Reused journal ID');journalIds.add(s.transaction_journal_id);
    assert.ok(s.description===description&&s.type==='deposit'&&s.source_id===revenue.id&&s.destination_id===asset.id&&s.currency_code===statement.currency&&s.reconciled===false&&cents(s.amount)===cents(statement.balance)&&(!enhanced||(s.date===statement.depositDate&&s.notes===`${prefix} notes ${label}`)),'Deposit read-back mismatch');
    return group;
  }
  const nativeDeposit=await deposit(native,'native deposit'),twinDeposit=await deposit(twin,'twin deposit');
  async function balances(asset){const out={};for(const day of [statement.start,statement.before,statement.end,statement.after]){
    const a=(await detail('accounts',asset.id,`?date=${day}`)).attributes;
    assert.ok(a.name===asset.name&&a.currency_code===statement.currency&&a.type==='asset','Account identity/currency mismatch');cents(a.current_balance);out[day]=a.current_balance;
  }return out;}
  async function snapshot(asset,groups){
    const related=groups.filter(g=>touches(g,asset.id));const views=[];
    for(const g of related){const d=groupView(await detail('transactions',g.id));assert.ok(same(d,g),'List/detail group mismatch');
      // New accounts should not have unknown group siblings. Stop rather than report unrelated fields.
      assert.ok(d.transactions.every(s=>s.source_id===asset.id||s.destination_id===asset.id),'Unexpected unrelated sibling');
      const events=await list(`transactions/${g.id}/piggy-bank-events`);
      views.push({...d,goalEventCount:events.length});
    }
    return {asset,balances:await balances(asset),groups:views.sort((a,b)=>a.id.localeCompare(b.id))};
  }
  // Exact match: query the account and global filtered surfaces that exposed the
  // shortfall correction even when the ordinary global list hid it.
  async function exactSurface(label,path,query,asset){
    let basis;const result=await collectProbeList(p=>p.startsWith('transactions?')?raw(`${path}?${query}&${p.slice('transactions?'.length)}`):raw(p),'transactions',v=>{if(Object.hasOwn(v,'countBasis'))basis=v;});
    assert.ok(result.rows&&['rows','journals'].includes(basis?.countBasis),'Incomplete exact surface: '+label);
    const groups=result.rows.map(groupView).filter(g=>touches(g,asset.id));
    emit(upper+' SURFACE',{label,total:basis.reportedTotal,countBasis:basis.countBasis,groups});
    return groups.sort((a,b)=>a.id.localeCompare(b.id));
  }
  async function exactSnapshot(){
    const surfaces={};for(const asset of [native,twin])for(const [path,type] of [[`accounts/${asset.id}/transactions`,'all'],[`accounts/${asset.id}/transactions`,'reconciliation'],[`accounts/${asset.id}/transactions`,'special'],['transactions','all'],['transactions','reconciliation'],['transactions','special'],[`currencies/${statement.currency}/transactions`,'reconciliation']]){
      const label=`${asset.id}:${path}:${type}`;surfaces[label]=await exactSurface(label,path,`start=${statement.start}&end=${statement.end}&type=${type}`,asset);
    }
    const details=[];for(const g of [nativeDeposit,twinDeposit]){
      const row=await detail('transactions',g.id);const journal=g.transactions[0].transaction_journal_id;
      const journalRow=(await api(`transaction-journals/${journal}`))?.data;assert.equal(journalRow?.id,g.id);assert.deepEqual(groupView(journalRow),groupView(row),'Group/journal mismatch');
      const links=await list(`transaction-journals/${journal}/links`);assert.equal(links.length,0,'Unexpected links');
      const attrs=structuredClone(row.attributes);if(g.id===nativeDeposit.id)delete attrs.updated_at;
      details.push({id:g.id,attributes:attrs,links:links.length});
    }
    const out={surfaces,details};emit(upper+' SNAPSHOT',out);return out;
  }
  const beforeGroups=(await list('transactions')).map(groupView);
  assert.equal(changedExisting(existingGroups,beforeGroups).length,0,'Original transactions changed during setup');
  assert.ok(beforeGroups.every(g=>groupIds.has(g.id)),'Unexpected group created during setup');
  const beforeNative=await snapshot(native,beforeGroups),beforeTwin=await snapshot(twin,beforeGroups);
  for(const [snap,depositGroup] of [[beforeNative,nativeDeposit],[beforeTwin,twinDeposit]]){
    assert.ok(snap.groups.length===1&&snap.groups[0].id===depositGroup.id&&snap.groups[0].goalEventCount===0,'Unexpected fixture groups or goal events');
    assert.equal(cents(snap.balances[statement.start]),0n,'Opening balance must be zero');
    for(const day of [statement.before,statement.end,statement.after])assert.equal(cents(snap.balances[day]),cents(statement.balance),'Fixture balance must equal statement opening ledger amount');
  }
  const beforeExact=enhanced?await exactSnapshot():null;
  if(enhanced){for(const [label,groups] of Object.entries(beforeExact.surfaces)){const expected=label.startsWith(native.id+':')?nativeDeposit:twinDeposit;assert.ok(groups.every(g=>same(g,expected)),'Unexpected exact setup surface');if(label.endsWith(':all'))assert.equal(groups.length,1,'Expected deposit missing from all surface');} }
  emit('BEFORE NATIVE',beforeNative);emit('BEFORE API TWIN',beforeTwin);
  if(usd)assert.equal((await api('currencies/primary'))?.data?.attributes?.code,primary,'Primary currency changed before native submission');
  const completed=await confirmNative({native,twin,statement,journalId:nativeDeposit.transactions[0].transaction_journal_id,description:nativeDeposit.transactions[0].description});
  // Native browser action is UI-driven; supported REST is used separately for read-back.
  await guard();
  const afterGroups=(await list('transactions')).map(groupView);
  const afterExact=enhanced?await exactSnapshot():null;
  // A correction may be absent from the unfiltered global list. Merge only
  // consistent, verified run-related records from the filtered surfaces.
  if(correctionCheck){const byId=new Map(afterGroups.map(g=>[g.id,g]));for(const groups of Object.values(afterExact.surfaces))for(const g of groups){
    if(byId.has(g.id))assert.ok(same(byId.get(g.id),g),'Conflicting filtered correction representation');else byId.set(g.id,g);
  }afterGroups.splice(0,afterGroups.length,...byId.values());}

  const afterNative=await snapshot(native,afterGroups),afterTwin=await snapshot(twin,afterGroups);
  const unrelatedChanged=changedExisting(beforeGroups.filter(g=>g.id!==nativeDeposit.id),afterGroups);
  const newGroups=afterGroups.filter(g=>!groupIds.has(g.id));
  const outsideNative=newGroups.filter(g=>!touches(g,native.id));
  emit('AFTER NATIVE',afterNative);emit('AFTER API TWIN',afterTwin);
  // Read exact source/destination account types of new native correction candidates; no account creation by guessed type.
  for(const g of newGroups.filter(g=>touches(g,native.id))){
    for(const s of g.transactions){const parties=[];for(const id of new Set([s.source_id,s.destination_id])){
      assert.ok(typeof id==='string'&&/^[1-9]\d*$/.test(id),'Missing correction account ID');
      const a=(await detail('accounts',id)).attributes;
      parties.push({id,...pick(a,['type','currency_code']),existedBeforeRun:originalAccountIds.has(id)});
    }emit('NATIVE NEW JOURNAL PARTIES',{groupId:g.id,journalId:s.transaction_journal_id,parties});}
  }
  let exactPreserved=true;
  if(exact){
    const expected=structuredClone(beforeExact);
    for(const groups of Object.values(expected.surfaces))for(const g of groups)if(g.id===nativeDeposit.id)g.transactions[0].reconciled=true;
    expected.details[0].attributes.transactions[0].reconciled=true;
    exactPreserved=same(expected,afterExact);
    emit('EXACT PRESERVATION',{matches:exactPreserved});
  }
  let excessPreserved=true;
  if(correctionCheck){
    const candidates=newGroups.filter(g=>touches(g,native.id));
    const correction=candidates.length===1?candidates[0]:null;
    const split=correction?.transactions.length===1?correction.transactions[0]:null;
    const expected=structuredClone(beforeExact);
    for(const groups of Object.values(expected.surfaces))for(const g of groups)if(g.id===nativeDeposit.id)g.transactions[0].reconciled=true;
    expected.details[0].attributes.transactions[0].reconciled=true;
    const actual=structuredClone(afterExact);
    for(const groups of Object.values(actual.surfaces))if(correction){const i=groups.findIndex(g=>g.id===correction.id);if(i!==-1)groups.splice(i,1);}
    let correctionMatches=false;
    if(split){
      const row=await detail('transactions',correction.id);
      const journal=(await api(`transaction-journals/${split.transaction_journal_id}`))?.data;
      const party=await detail('accounts',excess?split.destination_id:split.source_id);
      const links=await list(`transaction-journals/${split.transaction_journal_id}/links`);
      const events=await list(`transactions/${correction.id}/piggy-bank-events`);
      const labels=Object.keys(afterExact.surfaces).filter(k=>k.startsWith(native.id+':'));
      const present=labels.filter(k=>afterExact.surfaces[k].some(g=>g.id===correction.id));
      emit(upper+' CORRECTION',{group:row,party:{id:party.id,...pick(party.attributes,['type','currency_code','name'])},journalMatches:journal?.id===row.id&&same(groupView(journal),correction),links:links.length,goalEvents:events.length,surfaces:present});
      correctionMatches=same(groupView(row),correction)&&journal?.id===row.id&&same(groupView(journal),correction)&&
        split.type==='reconciliation'&&(excess?(split.source_id===native.id&&split.source_type==='Asset account'&&split.destination_type==='Reconciliation account'):(split.destination_id===native.id&&split.destination_type==='Asset account'&&split.source_type==='Reconciliation account'))&&
        party.attributes.type==='reconciliation'&&party.attributes.currency_code===statement.currency&&split.currency_code===statement.currency&&split.currency_id===nativeDeposit.transactions[0].currency_id&&
        cents(split.amount)===(usd?200n:1000n)&&split.date===statement.end+'T00:00:00+08:00'&&split.reconciled===true&&split.foreign_amount===null&&split.foreign_currency_id===null&&split.foreign_currency_code===null&&
        !journalIds.has(split.transaction_journal_id)&&links.length===0&&events.length===0&&
        [`${native.id}:accounts/${native.id}/transactions:all`,`${native.id}:transactions:all`,`${native.id}:transactions:reconciliation`,`${native.id}:transactions:special`,`${native.id}:currencies/${statement.currency}/transactions:reconciliation`].every(k=>present.includes(k))&&
        !Object.entries(afterExact.surfaces).some(([k,groups])=>k.startsWith(twin.id+':')&&groups.some(g=>g.id===correction.id));
    }
    const balancesMatch=[statement.start,statement.before].every(d=>beforeNative.balances[d]===afterNative.balances[d])&&[statement.end,statement.after].every(d=>cents(afterNative.balances[d])===cents(statement.target));
    excessPreserved=same(expected,actual)&&correctionMatches&&balancesMatch;
    emit(upper+' PRESERVATION',{matches:excessPreserved,depositAndTwinMatches:same(expected,actual),correctionMatches,balancesMatch});
  }
  let primaryPreserved=true;
  if(usd){const afterPrimary=(await api('currencies/primary'))?.data?.attributes?.code;primaryPreserved=afterPrimary===primary;emit('USD PRIMARY CONTROL',{before:primary,after:afterPrimary,matches:primaryPreserved});}
  const original=afterNative.groups.find(g=>g.id===nativeDeposit.id);
  const withoutFlag=transaction=>{const copy={...transaction};delete copy.reconciled;return copy;};
  const unchangedExceptFlag=!!original&&same(original.transactions.map(withoutFlag),nativeDeposit.transactions.map(withoutFlag))&&original.group_title===nativeDeposit.group_title&&original.goalEventCount===0;
  const summary={nativeActionCompleted:completed===true,twinUnchanged:same(beforeTwin,afterTwin),unrelatedChangedCount:unrelatedChanged.length,outsideNativeNewGroups:outsideNative.length,depositPreservedExceptFlag:unchangedExceptFlag,depositReconciled:original?.transactions[0]?.reconciled??null,newNativeGroups:newGroups.filter(g=>touches(g,native.id)).length,endingBalanceMatches:cents(afterNative.balances[statement.end])===cents(statement.target),allNewNativeJournalsUnique:new Set(afterGroups.flatMap(g=>g.transactions.map(s=>s.transaction_journal_id))).size===afterGroups.reduce((n,g)=>n+g.transactions.length,0)};
  emit('NATIVE OBSERVATION',summary);
  const incomplete=!(summary.nativeActionCompleted&&summary.twinUnchanged&&summary.unrelatedChangedCount===0&&summary.outsideNativeNewGroups===0&&summary.depositPreservedExceptFlag&&summary.depositReconciled===true&&summary.newNativeGroups===(exact?0:1)&&exactPreserved&&excessPreserved&&primaryPreserved&&(!exact||same(beforeNative.balances,afterNative.balances))&&summary.endingBalanceMatches&&summary.allNewNativeJournalsUnique);
  log(incomplete?'REVIEW: Native observation incomplete or different from candidate expectations. Stop this branch for review.':(exact?'OBSERVED: Native exact reference captured; zero new groups.':excess?'OBSERVED: Native excess reference captured; one negative correction.':usd?'OBSERVED: Native USD reference captured; one positive USD correction.':'OBSERVED: Native shortfall reference captured. API reconciliation contracts remain NOT RUN.'));
  return {incomplete:incomplete?1:0};
}
