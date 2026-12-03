import test from 'node:test';
import assert from 'node:assert/strict';
import { probeFlagUnset,guardedUnsetTransport,unsetPayload,reviewedUnsetEvidence } from './reconciliation-flag-unset.mjs';
import { recordedGroups } from './reconciliation-flags.mjs';
import { reference as r } from './reconciliation-discovery.mjs';
import { statement } from './reconciliation-contract.mjs';
const row=(id,attributes)=>({id,attributes});
const response=data=>({status:200,data:{data:structuredClone(data)}});
function fake(mode='success'){
  const groups=recordedGroups.map(g=>row(g.id,{group_title:g.group_title,created_at:'fixed',updated_at:'initial',transactions:structuredClone(g.transactions)}));
  const twin=groups[1],native=groups[0],correction=groups[2];
  const evidence={before:{groups:structuredClone(recordedGroups),balances:[{id:r.native,balances:{[statement.start]:'0',[statement.before]:'100.00',[statement.end]:'110.00',[statement.after]:'110.00'}},{id:r.twin,balances:{[statement.start]:'0',[statement.before]:'100.00',[statement.end]:'100.00',[statement.after]:'100.00'}}],associations:groups.map(g=>({id:g.id,links:0,goalEvents:0})),globalGroupCount:250},response:structuredClone(recordedGroups[1])};
  evidence.response.group_title='';evidence.response.transactions[0].reconciled=true;
  twin.attributes.group_title=mode==='original'||mode==='not-set'?null:mode==='named'?'unexpected title':'';
  twin.attributes.transactions[0].reconciled=mode!=='not-set';
  if(mode==='missing-title')delete twin.attributes.group_title;
  if(mode==='missing-flag')delete twin.attributes.transactions[0].reconciled;
  if(mode==='metadata')twin.attributes.transactions[0].notes='changed';
  if(mode==='correction')correction.attributes.transactions[0].amount='11.00';
  if(mode==='wrong-journal')twin.attributes.transactions[0].transaction_journal_id='999';
  if(mode==='extra-split')twin.attributes.transactions.push({...twin.attributes.transactions[0],transaction_journal_id:'999'});
  const unrelated=Array.from({length:247},(_,i)=>row(String(1000+i),{group_title:null,transactions:[{transaction_journal_id:String(2000+i),notes:'DO NOT EXPORT'}]}));
  const logs=[],calls=[];let guards=0,writes=0,claimed=false,twinReads=0;
  function page(data,p){const total=data.length,n=Number(p.get('page')),limit=Number(p.get('limit'));return {status:200,data:{data:structuredClone(data.slice((n-1)*limit,n*limit)),meta:{pagination:{total:total+(mode==='pagination'?1:0),total_pages:Math.max(1,Math.ceil(total/limit)),current_page:n}}}};}
  async function raw(path,method,body){
    calls.push(path);
    if(method==='PUT'){
      assert.equal(path,'transactions/291');assert.equal(body.transactions[0].reconciled,false);assert.equal(body.group_title,'');assert.ok(claimed);writes++;
      if(mode==='reject')return {status:422,data:{errors:{reconciled:['invalid']}}};
      twin.attributes.transactions[0].reconciled=false;twin.attributes.updated_at='after';
      if(mode==='title-null')twin.attributes.group_title=null;
      if(mode==='after-drift')twin.attributes.transactions[0].extra='changed';
      if(mode==='unrelated-drift')unrelated[0].attributes.transactions[0].notes='changed';
      if(mode==='after-metadata')twin.attributes.transactions[0].notes='changed';
      if(mode==='uncertain')throw Error('discarded response');
      const result=response(twin);if(mode==='response-drift')result.data.data.attributes.transactions[0].notes='response only';return result;
    }
    assert.equal(method,'GET');assert.equal(body,undefined);
    const [base,query]=path.split('?'),parts=base.split('/'),params=new URLSearchParams(query);
    if(parts[0]==='accounts'&&parts.length===2){const id=parts[1];
      if(id===r.revenue)return response(row(id,{name:r.prefix+' revenue',type:'revenue'}));
      if(id==='376')return response(row(id,{type:'reconciliation',currency_code:'PHP'}));
      const day=params.get('date');const balance=day===statement.start?'0':id===r.native&&day>=statement.end?'110.00':'100.00';
      return response(row(id,{name:mode==='identity'?'wrong':r.prefix+(id===r.native?' native shortfall':' API twin untouched'),type:'asset',currency_code:'PHP',virtual_balance:'0',current_balance:mode==='balance'&&id===r.twin?'101.00':balance}));
    }
    if(parts[2]==='links'||parts[2]==='piggy-bank-events')return page((mode==='links'&&parts[2]==='links'||mode==='goals'&&parts[2]==='piggy-bank-events')?[row('55',{})]:[],params);
    if(parts.length===2&&['transactions','transaction-journals'].includes(parts[0])){
      const g=groups.find(g=>g.id===parts[1]||g.attributes.transactions[0].transaction_journal_id===parts[1]);
      if(!g||mode==='detail-error'&&g.id===r.twinGroup)return {status:404,data:null};
      if(g.id===r.twinGroup&&parts[0]==='transactions'&&++twinReads===2&&mode==='stale')g.attributes.transactions[0].extra='stale';
      const result=response(g);if(mode==='journal-drift'&&parts[0]==='transaction-journals'&&g.id===r.twinGroup)result.data.data.attributes.transactions[0].notes='drift';return result;
    }
    assert.equal(params.get('type'),'all');
    let rows=base==='transactions'?[...groups,...unrelated]:parts[1]===r.native?[native,correction]:[twin];
    if(mode==='global-count'&&base==='transactions')rows=rows.slice(0,-1);
    if(mode==='list-drift'&&parts[1]===r.twin)rows=[{...twin,attributes:{...twin.attributes,group_title:'different'}}];
    if(mode==='membership'&&parts[1]===r.twin)rows=[...rows,unrelated[0]];
    return page(rows,params);
  }
  return {calls,logs,writes:()=>writes,run:()=>probeFlagUnset(guardedUnsetTransport(raw,()=>claimed),{evidence,guard:async()=>{guards++;if(mode==='guard'||mode==='final-guard'&&guards===4)throw Error('identity');},claim:()=>{if(mode==='claim')throw Error('existing marker');claimed=true;},log:x=>logs.push(x)})};
}

for(const mode of ['success','title-null'])test(`observes one guarded unset: ${mode}`,async()=>{const f=fake(mode),r=await f.run();assert.equal(r.complete,true,JSON.stringify(r));assert.equal(r.attempts,1);assert.equal(f.writes(),1);assert.equal(r.comparison.flag,false);assert.equal(r.comparison.titleExact,mode==='success');assert.ok(!f.logs.join('\n').includes('DO NOT EXPORT'));assert.ok(f.logs.some(x=>x.startsWith('BEFORE ')));assert.ok(f.logs.some(x=>x.startsWith('AFTER ')));});
for(const mode of ['original','not-set','named','missing-title','missing-flag','metadata','correction','wrong-journal','extra-split','identity','guard','balance','links','goals','journal-drift','list-drift','membership','global-count','pagination','detail-error','stale','claim'])test(`blocks pre-write ${mode}`,async()=>{const f=fake(mode),r=await f.run();assert.equal(r.complete,false);assert.equal(r.attempts,0);assert.equal(f.writes(),0);});
for(const mode of ['reject','uncertain','after-drift','unrelated-drift','after-metadata','response-drift','final-guard'])test(`stops after one attempt: ${mode}`,async()=>{const f=fake(mode),r=await f.run();assert.equal(r.complete,false);assert.equal(r.attempts,1);assert.equal(f.writes(),1);assert.ok(f.logs.some(x=>x.startsWith('AFTER GROUP')));});
test('transport refuses other paths, flags, extra keys and repeated PUT',async()=>{let calls=0,claimed=false;const row={id:'291',attributes:{group_title:'',transactions:structuredClone(recordedGroups[1].transactions)}};row.attributes.transactions[0].reconciled=true;const body=unsetPayload(row);const raw=guardedUnsetTransport(async()=>{calls++;},()=>claimed);assert.throws(()=>raw('transactions/291','PUT',body));claimed=true;for(const [path,method,payload] of [['transactions/290','PUT',body],['transactions/291','POST',body],['transactions/291','PUT',{...body,group_title:null}],['transactions/291','PUT',{...body,apply_rules:true}],['transactions/291','GET',body]])assert.throws(()=>raw(path,method,payload));await raw('transactions/291','PUT',body);assert.throws(()=>raw('transactions/291','PUT',body));assert.equal(calls,1);});
test('reviewed evidence refuses changed original or marker',()=>{assert.throws(()=>reviewedUnsetEvidence('changed','wrong','changed'));});
