// M3.0 native-only split reference. No reconciliation REST writes.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { cents } from './seed.mjs';
import { groupView, exactStatement, assertFreshResource } from './reconciliation-contract.mjs';
import { collectProbeList } from './transaction-links-contract.mjs';
const days=[exactStatement.start,exactStatement.before,exactStatement.end,exactStatement.after];
const ok=r=>r.status>=200&&r.status<300;
const equal=(a,b)=>{try{assert.deepEqual(a,b);return true;}catch{return false;}};
const sort=rows=>[...rows].sort((a,b)=>a.id.localeCompare(b.id));
const journalSort=rows=>[...rows].sort((a,b)=>a.transaction_journal_id.localeCompare(b.transaction_journal_id));
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const touches=(s,id)=>s.source_id===id||s.destination_id===id;
const numeric=/^[1-9]\d*$/;
export function assertSplitGeometry(rows){
  assert.equal(rows.length,2);
  assert.ok(rows.every(r=>r.type==='transfer'&&r.source_id===rows[0].source_id&&r.destination_id===rows[0].destination_id&&r.source_id!==r.destination_id),'Split transfer requires shared distinct source/destination');
  assert.deepEqual(rows.map(r=>cents(r.amount)),[6000n,4000n]);
}
export function fullSplit(row,ignoreUpdated=false){
  const v={id:row.id,attributes:structuredClone(row.attributes)};
  groupView(row);v.attributes.transactions=journalSort(v.attributes.transactions);
  if(ignoreUpdated)delete v.attributes.updated_at;
  return v;
}
export function requireProjection(row,full,requiredIds=[]){
  assert.equal(row.id,full.id,'Projected group ID mismatch');
  assert.equal(row.group_title,full.group_title,'Projected group title mismatch');
  assert.ok(row.transactions.length>0,'Empty group projection');
  const ids=new Set(row.transactions.map(s=>s.transaction_journal_id));
  assert.equal(ids.size,row.transactions.length,'Duplicate projected journal');
  for(const s of row.transactions)assert.deepEqual(s,full.transactions.find(x=>x.transaction_journal_id===s.transaction_journal_id),'Projected journal differs from detail');
  for(const id of requiredIds)assert.ok(ids.has(id),'Required journal missing from projection');
  return row;
}
export function flagExpected(row,journalId,flag=true){
  const v=structuredClone(row);const splits=v.attributes?.transactions??v.transactions;
  const s=splits.find(x=>x.transaction_journal_id===journalId);if(s)s.reconciled=flag;
  return v;
}
// Use the existing complete journal-aware reader for each list. Account lists can expose
// either the complete group or a relevant projection; require all touching journals.
export async function probeNativeSplit(api,raw,{nonce=randomBytes(5).toString('hex'),log=console.log,confirmNative,restFlag,afterVerifiedSet,recovery=false,guard}={}){
  assert.match(nonce,/^[a-f0-9]{10}$/);assert.equal(typeof guard,'function');assert.ok((typeof confirmNative==='function') !== (typeof restFlag==='function'),'Exactly one submission mode required');
  const prefix=`Parity M30 ${nonce}`,statement=exactStatement;
  const emit=(tag,value)=>log(`${tag} ${JSON.stringify(value)}`);
  const get=(p,m='GET',b)=>{assert.equal(m,'GET');assert.equal(b,undefined);return raw(p,'GET');};
  async function list(path,query=''){
    let summary;const alias=path==='transactions'||path.endsWith('/transactions')?'transactions':path;
    const result=await collectProbeList(p=>p.startsWith(alias+'?')?get(path+'?'+(query?query+'&':'')+p.slice(alias.length+1)):get(p),alias,v=>{if(Object.hasOwn(v,'countBasis'))summary=v;});
    assert.ok(result.rows&&['rows','journals'].includes(summary?.countBasis),'Incomplete split list: '+path);
    return {rows:result.rows,total:summary.reportedTotal,basis:summary.countBasis};
  }
  async function detail(path,id){const row=(await api(path))?.data;assert.equal(row?.id,id,'Split detail identity mismatch');return row;}
  const oldAccounts=(await list('accounts')).rows;
  const allQuery='type=all';
  const original=sort((await list('transactions',allQuery)).rows.map(groupView));
  const accountIds=new Set(oldAccounts.map(r=>r.id)),groupIds=new Set(original.map(g=>g.id)),journalIds=new Set(original.flatMap(g=>g.transactions.map(s=>s.transaction_journal_id)));
  const currencies=(await list('currencies')).rows;
  const php=currencies.filter(r=>r.attributes.code==='PHP'&&r.attributes.enabled===true&&r.attributes.decimal_places===2);assert.equal(php.length,1);
  assert.match(php[0].id,numeric);
  await guard();
  let setupWrites=0;
  async function create(path,body,ids,label){
    assert.ok(['accounts','transactions'].includes(path)&&setupWrites<5,'Unexpected fixture write');setupWrites++;
    const r=await raw(path,'POST',body);emit('SPLIT SETUP',{path,label,status:r.status,validationKeys:Object.keys(r.data?.errors??{}).filter(k=>/^[A-Za-z0-9_.-]{1,100}$/.test(k))});
    assert.ok(ok(r),'Split fixture creation rejected; do not retry');const id=assertFreshResource(r.data?.data,ids);return detail(`${path}/${id}`,id);
  }
  async function asset(label){const name=`${prefix} ${label}`;const row=await create('accounts',{name,type:'asset',active:true,account_role:'defaultAsset',currency_code:'PHP',virtual_balance:'0.00',include_net_worth:false},accountIds,label);assert.equal(row.attributes.name,name);assert.equal(row.attributes.type,'asset');assert.equal(row.attributes.currency_code,'PHP');assert.equal(cents(row.attributes.virtual_balance),0n);return {id:row.id,name};}
  const source=await asset('split source'),native=await asset('native split selected'),twin=await asset('API split twin selected');
  async function createGroup(label,a){
    const title=`${prefix} ${label}`;
    const transactions=[a,a].map((dst,i)=>({type:'transfer',date:statement.depositDate,amount:i?'40.00':'60.00',currency_code:'PHP',description:`${title} journal ${i+1}`,source_id:source.id,destination_id:dst.id,reconciled:false,order:i,notes:`${title} notes ${i+1}`}));
    assertSplitGeometry(transactions);
    const row=await create('transactions',{group_title:title,apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,transactions},groupIds,label);
    const view=groupView(row);assert.equal(view.group_title,title);assert.equal(view.transactions.length,2);
    for(const expected of transactions){const found=view.transactions.find(s=>s.description===expected.description);assert.ok(found,'Split journal missing');assert.match(found.transaction_journal_id,numeric);assert.ok(!journalIds.has(found.transaction_journal_id),'Reused journal ID');journalIds.add(found.transaction_journal_id);
      for(const key of ['type','date','currency_code','description','source_id','destination_id','reconciled','notes'])assert.equal(found[key],expected[key],`Fixture field mismatch: ${key}`);
      assert.equal(cents(found.amount),cents(expected.amount));assert.equal(found.currency_id,php[0].id);assert.equal(found.source_type,'Asset account');assert.equal(found.destination_type,'Asset account');
    }
    assert.equal(new Set(view.transactions.map(s=>s.order)).size,2,'Split order must be distinct');
    return view;
  }
  const nativeGroup=await createGroup('native split',native),twinGroup=await createGroup('API split twin',twin);
  const selected=nativeGroup.transactions.find(s=>cents(s.amount)===6000n),untouched=nativeGroup.transactions.find(s=>cents(s.amount)===4000n);
  emit('SPLIT CASE',{nonce,statement,source,native,twin,nativeGroup,twinGroup,selectedJournal:selected.transaction_journal_id,siblingJournal:untouched.transaction_journal_id});
  const related=[nativeGroup.id,twinGroup.id],assets=[source,native,twin];
  const scopeQuery=`start=${statement.start}&end=${statement.end}`;
  async function snapshot(label){
    emit('SPLIT SNAPSHOT START',{label});
    const details=[],views=new Map(),journalDetails=[],associations=[],balances=[],surfaces=[];
    for(const id of related){const row=await detail(`transactions/${id}`,id),full=groupView(row);views.set(id,full);details.push(fullSplit(row,id===nativeGroup.id));if(restFlag&&id===nativeGroup.id)emit('REST SPLIT TARGET TIMESTAMP',{label,id,updated_at:row.attributes.updated_at??null});emit('SPLIT GROUP',{label,row:details.at(-1)});
      assert.equal(full.transactions.length,2,'Split membership changed');
      for(const s of full.transactions){const j=s.transaction_journal_id,jrow=await detail(`transaction-journals/${j}`,id);const jview=groupView(jrow);emit('SPLIT JOURNAL',{label,journal:j,view:jview});requireProjection(jview,full,[j]);journalDetails.push({journal:j,view:jview});
        const links=(await list(`transaction-journals/${j}/links`)).rows;associations.push({journal:j,links:links.length});assert.equal(links.length,0,'Unexpected journal links');}
      const events=(await list(`transactions/${id}/piggy-bank-events`)).rows;associations.push({group:id,goalEvents:events.length});assert.equal(events.length,0,'Unexpected goal events');
    }
    for(const a of assets)for(const day of days){const row=await detail(`accounts/${a.id}?date=${day}`,a.id);assert.equal(row.attributes.name,a.name);assert.equal(row.attributes.type,'asset');assert.equal(row.attributes.currency_code,'PHP');cents(row.attributes.current_balance);balances.push({id:a.id,day,amount:row.attributes.current_balance});}
    emit('SPLIT BALANCES',{label,balances});
    const filters=[['transactions',allQuery,null,true],...['all','reconciliation','special'].map(type=>['transactions',`${scopeQuery}&type=${type}`,null,type==='all']),['currencies/PHP/transactions',`${scopeQuery}&type=reconciliation`,null,false],...assets.flatMap(a=>['all','reconciliation','special'].map(type=>[`accounts/${a.id}/transactions`,`${scopeQuery}&type=${type}`,a.id,type==='all']))];
    for(const [path,query,account,requireAll] of filters){const result=await list(path,query),groups=sort(result.rows.map(groupView)),known=groups.filter(g=>related.includes(g.id));
      for(const g of known){const full=views.get(g.id);const required=account?full.transactions.filter(s=>touches(s,account)).map(s=>s.transaction_journal_id):requireAll?full.transactions.map(s=>s.transaction_journal_id):[];if(account)assert.ok(required.length,'Unrelated group in asset list');requireProjection(g,full,required);}
      if(requireAll){for(const full of views.values())if(!account||full.transactions.some(s=>touches(s,account)))assert.ok(known.some(g=>g.id===full.id),'Expected split missing from all list');}
      emit('SPLIT SURFACE',{label,path,query,total:result.total,basis:result.basis,knownIds:known.map(g=>g.id),otherIds:groups.filter(g=>!related.includes(g.id)).map(g=>g.id),...(account?{unexpected:groups.filter(g=>!related.includes(g.id))}:{})});
      if(account)assert.equal(groups.length,known.length,'Unexpected fixture account group');
      // Hash unrelated selected-field views rather than exporting unrelated records.
      surfaces.push({path,query,total:result.total,basis:result.basis,known,other:groups.filter(g=>!related.includes(g.id)).map(g=>({id:g.id,hash:hash(g)}))});
    }
    const out={details,journalDetails,associations,balances,surfaces};
    if(restFlag){
      const rows=(await list('accounts')).rows;
      out.accounts=sort(rows.map(r=>({id:r.id,name:r.attributes.name,type:r.attributes.type,currency_code:r.attributes.currency_code,active:r.attributes.active})));
      for(const a of assets){const row=out.accounts.find(r=>r.id===a.id);assert.equal(row?.name,a.name);assert.equal(row.type,'asset');assert.equal(row.currency_code,'PHP');assert.equal(row.active,true);}
    }
    emit(label,out);return out;
  }
  const before=await snapshot('SPLIT BEFORE');
  const beforeGlobal=before.surfaces[0];assert.deepEqual(beforeGlobal.other,original.map(g=>({id:g.id,hash:hash(g)})),'Prior groups changed during fixture setup');
  for(const d of before.details)assert.deepEqual(groupView(d),d.id===nativeGroup.id?nativeGroup:twinGroup,'Fixture changed before native submission');
  for(const b of before.balances){const expected=b.day===statement.start?0n:b.id===source.id?-20000n:10000n;assert.equal(cents(b.amount),expected,'Unexpected split fixture balance');}
  if(restFlag){
    // All fixture writes are finished. The REST callback alone owns the bounded PUTs.
    const id=nativeGroup.id,journal=selected.transaction_journal_id,sibling=untouched.transaction_journal_id;
    function expectedSnapshot(base,flag){
      const next=structuredClone(base);
      next.details=next.details.map(d=>d.id===id?flagExpected(d,journal,flag):d);
      next.journalDetails=next.journalDetails.map(j=>({...j,view:j.view.id===id?flagExpected(j.view,journal,flag):j.view}));
      for(const surface of next.surfaces)surface.known=surface.known.map(g=>g.id===id?flagExpected(g,journal,flag):g);
      return next;
    }
    let current=before,attempts=0,recoveredSet=false,resumeVerified=false;
    for(const flag of [true,false]){
      await guard();
      const expected=expectedSnapshot(current,flag),target=current.details.find(d=>d.id===id);
      const fresh=await detail(`transactions/${id}`,id);
      assert.deepEqual(fullSplit(fresh,true),target,'Stale split before PUT');
      for(const j of [journal,sibling])requireProjection(groupView(await detail(`transaction-journals/${j}`,id)),groupView(fresh),[j]);
      const result=await restFlag({row:fresh,journal,sibling,flag,nonce});attempts++;
      // Always read back after submission, even if response was lost or rejected.
      let after;
      try{await guard();after=await snapshot(flag?'REST SPLIT SET AFTER':'REST SPLIT UNSET AFTER');}
      catch(error){if(recovery)emit('FLAG RECOVERY UNCERTAIN',{flag,attempts,disposition:'uncertain-or-mismatch',reason:'incomplete-authoritative-read',retry:false});throw error;}
      const actual=after.details.find(d=>d.id===id).attributes.transactions;
      const matches=equal(expected,after),unchanged=equal(current,after);
      const responseMatch=result.response!==null&&equal(groupView(result.response),groupView(expected.details.find(d=>d.id===id)));
      const confirmedByResponse=result.status>=200&&result.status<300&&matches&&responseMatch;
      // Only the deliberately injected response discard is eligible for this bounded
      // recovery path. Real transport ambiguity is not treated as a proven injection.
      const recovered=recovery&&flag&&result.discarded===true&&result.status===null&&result.response===null&&matches&&!unchanged;
      const accepted=confirmedByResponse||recovered;
      const comparison={flag,attempts,status:result.status,selectedFlag:actual.find(s=>s.transaction_journal_id===journal)?.reconciled??null,siblingFlag:actual.find(s=>s.transaction_journal_id===sibling)?.reconciled??null,matches,unchanged,responseMatch,accepted,disposition:accepted?'applied-confirmed':result.status===422&&unchanged?'rejected-confirmed-unchanged':'uncertain-or-mismatch'};
      emit('REST SPLIT COMPARISON',comparison);
      if(!accepted)return {incomplete:1,attempts,comparison,...(recovery?{recovery:false}:{})};
      if(recovery&&flag){
        recoveredSet=recovered;assert.ok(recoveredSet,'Expected simulated response discard');
        emit('FLAG RECOVERY PARTIAL',{set:'applied-confirmed',unset:'not-submitted',attempts,automaticRetry:false,simulatedInterruption:true});
        // Simulated pre-submit interruption of step two. There is no second PUT yet.
        // Resume only the explicitly planned, never-submitted undo after a complete
        // fresh read of the exact known applied state; do not replay the set.
        let freshState;
        try{await guard();freshState=await snapshot('FLAG RECOVERY RESUME BEFORE');}
        catch(error){emit('FLAG RECOVERY UNCERTAIN',{flag:false,attempts,disposition:'not-submitted',reason:'incomplete-resume-read',retry:false});throw error;}
        resumeVerified=equal(after,freshState);
        emit('FLAG RECOVERY RESUME',{set:'applied-confirmed',unset:'not-submitted',attempts,completeRead:true,matches:resumeVerified,permitPlannedUndo:resumeVerified});
        if(!resumeVerified)return {incomplete:1,attempts,recovery:false,comparison:{disposition:'stale-resume',unset:'not-submitted'}};
        after=freshState;
      }
      if(flag&&afterVerifiedSet)await afterVerifiedSet({preview:fresh,verified:after.details.find(d=>d.id===id),journal,sibling});
      current=after;
    }
    assert.deepEqual(current,before,'Round-trip snapshot differs from original');
    return {incomplete:0,attempts,roundTrip:true,...(recovery?{recovery:recoveredSet&&resumeVerified}: {})};
  }
  const completed=await confirmNative({native,twin,statement,journalId:selected.transaction_journal_id,description:selected.description,splitSibling:{journalId:untouched.transaction_journal_id,description:untouched.description}});
  await guard();
  const after=await snapshot('SPLIT AFTER');
  const expected=structuredClone(before);
  expected.details=expected.details.map(d=>d.id===nativeGroup.id?flagExpected(d,selected.transaction_journal_id):d);
  expected.journalDetails=expected.journalDetails.map(j=>({...j,view:j.view.id===nativeGroup.id?flagExpected(j.view,selected.transaction_journal_id):j.view}));
  for(const surface of expected.surfaces)surface.known=surface.known.map(g=>g.id===nativeGroup.id?flagExpected(g,selected.transaction_journal_id):g);
  const actual=after.details.find(d=>d.id===nativeGroup.id)?.attributes.transactions;
  const comparison={nativeCompleted:completed===true,selectedFlag:actual?.find(s=>s.transaction_journal_id===selected.transaction_journal_id)?.reconciled??null,siblingFlag:actual?.find(s=>s.transaction_journal_id===untouched.transaction_journal_id)?.reconciled??null,detailsMatch:equal(expected.details,after.details),journalDetailsMatch:equal(expected.journalDetails,after.journalDetails),associationsMatch:equal(expected.associations,after.associations),balancesMatch:equal(expected.balances,after.balances),surfacesMatch:equal(expected.surfaces,after.surfaces),setupWrites};
  emit('SPLIT COMPARISON',comparison);
  return {incomplete:comparison.nativeCompleted&&comparison.selectedFlag===true&&comparison.siblingFlag===false&&comparison.detailsMatch&&comparison.journalDetailsMatch&&comparison.associationsMatch&&comparison.balancesMatch&&comparison.surfacesMatch?0:1};
}
