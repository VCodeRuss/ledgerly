import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnoseInterruptedFlag,readInterruptedEvidence,readOnlyRecoveryTransport,originalReport } from './reconciliation-flag-recovery.mjs';
import { recordedGroups } from './reconciliation-flags.mjs';
import { reference as r } from './reconciliation-discovery.mjs';
import { statement } from './reconciliation-contract.mjs';
const row=(id,attributes)=>({id,attributes});
const response=data=>({status:200,data:{data:structuredClone(data)}});
function fake(mode='normalized'){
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
  const logs=[],calls=[];let guards=0;
  function page(data,p){const total=data.length,n=Number(p.get('page')),limit=Number(p.get('limit'));return {status:200,data:{data:structuredClone(data.slice((n-1)*limit,n*limit)),meta:{pagination:{total:total+(mode==='pagination'?1:0),total_pages:Math.max(1,Math.ceil(total/limit)),current_page:n}}}};}
  async function raw(path,method,body){
    assert.equal(method,'GET');assert.equal(body,undefined);calls.push(path);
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
      const result=response(g);if(mode==='journal-drift'&&parts[0]==='transaction-journals'&&g.id===r.twinGroup)result.data.data.attributes.transactions[0].notes='drift';return result;
    }
    assert.equal(params.get('type'),'all');
    let rows=base==='transactions'?[...groups,...unrelated]:parts[1]===r.native?[native,correction]:[twin];
    if(mode==='global-count'&&base==='transactions')rows=rows.slice(0,-1);
    if(mode==='list-drift'&&parts[1]===r.twin)rows=[{...twin,attributes:{...twin.attributes,group_title:'different'}}];
    if(mode==='membership'&&parts[1]===r.twin)rows=[...rows,unrelated[0]];
    return page(rows,params);
  }
  return {calls,logs,run:()=>diagnoseInterruptedFlag(raw,{evidence,guard:async()=>{guards++;if(mode==='guard'||mode==='final-guard'&&guards===2)throw Error('identity');},log:x=>logs.push(x)})};
}
for(const [mode,disposition,flag,titleForm] of [['normalized','set-observed-title-normalized',true,'empty'],['original','set-observed-title-original',true,'null'],['not-set','flag-not-set-on-read-back',false,'null']])test(`diagnoses ${mode} without authorizing write`,async()=>{const f=fake(mode),x=await f.run();assert.equal(x.incomplete,0);assert.equal(x.mismatches,0);assert.equal(x.writes,0);assert.equal(x.disposition,disposition);assert.equal(x.flag,flag);assert.equal(x.titleForm,titleForm);assert.equal(x.globalGroupCount,250);assert.ok(f.calls.includes('transactions?type=all&limit=50&page=5'));assert.ok(!f.logs.join('\n').includes('DO NOT EXPORT'));assert.ok(f.logs.some(l=>l.startsWith('LIMITS ')));});
for(const mode of ['named','missing-title','missing-flag','metadata','correction','balance','links','goals','journal-drift','list-drift','membership','global-count'])test(`reports mismatch: ${mode}`,async()=>{const f=fake(mode),x=await f.run();assert.ok(x.mismatches>0);assert.equal(x.writes,0);assert.equal(x.disposition,'review-other-differences');assert.ok(f.logs.some(l=>l.startsWith('ASSOCIATIONS ')));});
for(const mode of ['wrong-journal','extra-split','pagination','detail-error','final-guard'])test(`reports incomplete: ${mode}`,async()=>{const f=fake(mode),x=await f.run();assert.ok(x.incomplete>0);assert.equal(x.writes,0);assert.equal(x.disposition,'review-other-differences');});
for(const mode of ['identity','guard'])test(`blocks wrong identity: ${mode}`,async()=>{const f=fake(mode),x=await f.run();assert.equal(x.disposition,'identity-blocked');assert.ok(!f.calls.some(p=>p.startsWith('transactions')));assert.equal(x.writes,0);});
test('prior evidence rejects wrong marker or edited report',()=>{assert.throws(()=>readInterruptedEvidence('','other'),/marker mismatch/);assert.throws(()=>readInterruptedEvidence('edited',originalReport+'\n'),/reviewed evidence/);});
test('read-only transport refuses write and GET with body',async()=>{let calls=0;const get=readOnlyRecoveryTransport(async(path,method)=>{calls++;assert.equal(method,'GET');return path;});for(const method of ['PUT','POST','DELETE','PATCH'])assert.throws(()=>get('transactions/291',method),/write refused/);assert.throws(()=>get('transactions/291','GET',{}),/body refused/);assert.equal(calls,0);assert.equal(await get('transactions/291'),'transactions/291');assert.equal(calls,1);});
