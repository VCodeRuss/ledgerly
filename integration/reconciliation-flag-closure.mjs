// M3.0 stage 3c: evidence adjudication and GET-only timestamp control.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { reviewedUnsetEvidence, unsetReport } from './reconciliation-flag-unset.mjs';
export const closureReport='reconciliation-flag-closure-613f1f231c.md';
const sha=s=>createHash('sha256').update(s).digest('hex');
const allowedUndated=new Set(['373','376']);
const paths=['accounts/373','accounts/376','accounts/374?date=2025-06-30','accounts/375?date=2025-06-30','transactions/290','transactions/291','transactions/292','transaction-journals/302'];
const parse=(text,label)=>{const lines=text.split('\n').filter(l=>l.startsWith(label+' {'));assert.equal(lines.length,1);return JSON.parse(lines[0].slice(label.length+1));};
function instant(s){assert.ok(typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)$/.test(s));const n=Date.parse(s);assert.ok(Number.isFinite(n));return n;}
function compareAccount(a,b,{advance=false}={}){
  assert.equal(a.row.id,b.row.id);assert.equal(a.date,b.date);
  if(a.date!==undefined||!allowedUndated.has(a.row.id)){assert.deepEqual(a,b);return null;}
  const x=structuredClone(a),y=structuredClone(b),old=x.row.attributes.current_balance_date,next=y.row.attributes.current_balance_date;
  const elapsed=(instant(next)-instant(old))/1000;
  if(advance){assert.ok(elapsed>0&&elapsed<=60,'Undated timestamp did not advance within control window');assert.equal(old.slice(0,10),next.slice(0,10),'Control crossed calendar day');assert.equal(old.slice(19),next.slice(19),'Offset changed');}
  delete x.row.attributes.current_balance_date;delete y.row.attributes.current_balance_date;assert.deepEqual(x,y);
  return {id:a.row.id,before:old,after:next,elapsedSeconds:elapsed};
}
export function adjudicateSnapshots(before,after){
  assert.equal(before.accounts.length,10);assert.equal(after.accounts.length,10);
  const timestamps=before.accounts.map((a,i)=>compareAccount(a,after.accounts[i],{advance:true})).filter(Boolean);
  assert.deepEqual(timestamps.map(x=>x.id),['373','376']);
  const details=structuredClone(before.details);const twin=details.find(g=>g.id==='291');assert.equal(twin.attributes.group_title,'');assert.equal(twin.attributes.transactions.length,1);assert.equal(twin.attributes.transactions[0].transaction_journal_id,'302');assert.equal(twin.attributes.transactions[0].reconciled,true);twin.attributes.transactions[0].reconciled=false;assert.deepEqual(details,after.details);
  assert.deepEqual(before.associations,after.associations);
  assert.deepEqual(before.lists.map(l=>l.path),['accounts/374/transactions','accounts/375/transactions','transactions']);
  assert.deepEqual(before.lists.map(l=>l.groups.length),[2,1,250]);
  assert.equal(before.lists[2].groups.reduce((n,g)=>n+g.journals.length,0),261);
  const expected=structuredClone(before.lists);let targetHashes=0;
  for(const [i,list] of expected.entries()){for(const g of list.groups){if(g.id==='291'){const actual=after.lists[i].groups.find(x=>x.id===g.id);assert.ok(actual);assert.notEqual(g.hash,actual.hash);g.hash=actual.hash;targetHashes++;}}}
  assert.equal(targetHashes,2);assert.deepEqual(expected,after.lists);
  return {timestamps,targetHashes,groups:250,journals:261};
}
export function reviewedClosureEvidence(original,marker,recovery,unset,unsetAttempt){
  reviewedUnsetEvidence(original,marker,recovery);assert.equal(unsetAttempt.trim(),unsetReport);
  const text=unset.replace(/\r\n/g,'\n');assert.equal(sha(text),'d2f0adf18fe19785cdcd92149f3eef11fa55c334269a9d8547c266583b31cba4','Unset report differs from reviewed evidence');
  const before=parse(text,'BEFORE'),after=parse(text,'AFTER'),result=parse(text,'UNSET RESULT'),c=result.comparison;
  assert.ok(result.attempts===1&&result.status===200&&!result.transportError&&!result.complete&&result.incomplete===1&&result.fixtureBefore&&result.fixtureAfter&&result.priorRetained);
  assert.ok(c.flag===false&&c.titleForm==='empty'&&c.titleExact&&c.responseMatches&&c.detailsMatch&&!c.accountsMatch&&c.associationsMatch&&c.listsMatch&&c.listChanges.every(l=>!l.changed.length&&!l.added.length));
  return {after,historical:adjudicateSnapshots(before,after)};
}
export function closureTransport(raw){return (path,method='GET',body)=>{assert.ok(paths.includes(path)&&method==='GET'&&body===undefined,'Closure transport refused');return raw(path,'GET');};}
export async function probeFlagClosure(raw,{evidence,guard,log=console.log,pause=()=>delay(2500)}={}){
  const get=closureTransport(raw),emit=(label,value)=>log(`${label} ${JSON.stringify(value)}`);let checkpoint='historical',controls=[];
  async function detail(path,id){checkpoint=path;const res=await get(path);emit('GET',{path,status:res.status});assert.equal(res.status,200);const row=res.data?.data;assert.equal(row?.id,id);assert.ok(row.attributes);return {id:row.id,attributes:row.attributes};}
  async function accountSample(label){const out=[];for(const path of paths.slice(0,4)){const [base,date]=path.split('?date=');const id=base.split('/')[1];const baseline=evidence.after.accounts.find(a=>a.row.id===id&&a.date===date);assert.ok(baseline);const row=await detail(path,id),sample=date?{date,row}:{row};compareAccount(baseline,sample);emit(label,sample);out.push(sample);}return out;}
  async function groups(label){for(const path of paths.slice(4)){const id=path.startsWith('transaction-journals')?'291':path.split('/')[1];const row=await detail(path,id);if(id==='291')delete row.attributes.updated_at;assert.deepEqual(row,evidence.after.details.find(g=>g.id===id));emit(label,row);}}
  try{await guard();emit('HISTORICAL',evidence.historical);await groups('FIRST GROUP');const a=await accountSample('FIRST ACCOUNT');await pause();const b=await accountSample('SECOND ACCOUNT');controls=a.map((x,i)=>compareAccount(x,b[i],{advance:true})).filter(Boolean);emit('TIMESTAMP CONTROLS',controls);assert.deepEqual(controls.map(x=>x.id),['373','376']);await groups('SECOND GROUP');await guard();return {complete:true,incomplete:0,writes:0,flag:false,timestampControls:controls.length,datedControls:2};}
  catch{emit('INCOMPLETE',{checkpoint,reason:'Evidence, identity, timestamp or preservation control failed; no writes'});return {complete:false,incomplete:1,writes:0,flag:null,timestampControls:controls.length};}
}
