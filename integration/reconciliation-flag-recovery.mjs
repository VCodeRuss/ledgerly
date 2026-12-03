// M3.0 interrupted flag attempt: diagnostic only. Never authorizes a write.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { cents } from './seed.mjs';
import { groupView } from './reconciliation-contract.mjs';
import { recordedGroups } from './reconciliation-flags.mjs';
import { reference as r } from './reconciliation-discovery.mjs';
import { collectProbeList } from './transaction-links-contract.mjs';

export const originalReport='reconciliation-flags-613f1f231c.md';
export const attemptMarker='reconciliation-flags-613f1f231c.attempt';
export const recoveryReport='reconciliation-flag-recovery-613f1f231c.md';
const digest='9130d771c93e80a4f1fca46fe7c0dad42797da990dd514cb057d781e451b8fc5';
export function readInterruptedEvidence(text,marker){
  assert.equal(marker.trim(),originalReport,'Original attempt marker mismatch');
  const normalized=text.replace(/\r\n/g,'\n');
  assert.equal(createHash('sha256').update(normalized).digest('hex'),digest,'Original report does not match reviewed evidence');
  const parse=label=>{const lines=normalized.split('\n').filter(l=>l.startsWith(label+' '));assert.equal(lines.length,1);return JSON.parse(lines[0].slice(label.length+1));};
  const before=parse('BEFORE'), response=parse('PUT RESPONSE'), result=parse('FLAG RESULT');
  assert.deepEqual(before.groups,recordedGroups);
  assert.equal(result.attempts,1);assert.equal(result.phase,'set');assert.equal(result.restored,false);
  assert.equal(result.lastState,'uncertain');assert.equal(parse('HTTP RESULT').status,200);
  assert.equal(response.id,r.twinGroup);assert.equal(response.group_title,'');assert.equal(response.transactions[0].reconciled,true);
  return {before,response};
}
export function readOnlyRecoveryTransport(raw){
  return (path,method='GET',body)=>{assert.equal(method,'GET','Recovery transport: write refused');assert.equal(body,undefined,'Recovery transport: body refused');return raw(path,'GET');};
}
const full=row=>{const attributes={...row.attributes};delete attributes.updated_at;return {id:row.id,attributes};};
const title=row=>Object.hasOwn(row.attributes,'group_title')?{present:true,value:row.attributes.group_title}:{present:false};
// Differences identify field paths only; no unrelated transaction data is exported.
function differences(a,b,path=''){
  if(equal(a,b))return [];
  if(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)){
    return [...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(k=>Object.hasOwn(a,k)&&Object.hasOwn(b,k)?differences(a[k],b[k],`${path}/${k}`):[`${path}/${k}`]);
  }
  return [path||'/'];
}
const sorted=ids=>[...ids].sort();
export async function diagnoseInterruptedFlag(raw,{evidence,guard,log=console.log}={}){
  assert.equal(typeof guard,'function');assert.deepEqual(evidence.before.groups,recordedGroups);
  const get=readOnlyRecoveryTransport(raw),{before,response}=evidence;
  const emit=(label,value)=>log(`${label} ${JSON.stringify(value)}`);
  const details=new Map(), observedBalances=[],observedAssociations=[];
  let incomplete=0,mismatches=0,flag=null,storedTitle='unknown',titleForm='unknown',globalGroupCount=null;
  const check=(label,ok)=>{if(!ok)mismatches++;emit('CHECK',{label,ok});};
  const step=async(label,fn)=>{try{return await fn();}catch{incomplete++;emit('INCOMPLETE',{label,reason:'Required GET, identity, shape or pagination check failed'});return undefined;}};
  async function detail(path,id){const x=await get(path);emit('GET DETAIL',{path,status:x.status});assert.equal(x.status,200);assert.equal(x.data?.data?.id,id);assert.ok(x.data.data.attributes);return x.data.data;}
  async function list(path,grouped=false){let basis;
    const result=await collectProbeList(grouped?p=>get(p.startsWith('transactions?')?`${path}?type=all&${p.slice('transactions?'.length)}`:p):get,grouped?'transactions':path,m=>{if(Object.hasOwn(m,'countBasis'))basis=m.countBasis;emit('PAGINATION',{...m,path});});
    assert.ok(result.rows&&['rows','journals'].includes(basis));return result.rows;
  }
  // Verify the actual account identities first; no report of arbitrary transaction bodies.
  try{
    await guard();
    for(const [id,label] of [[r.native,'native shortfall'],[r.twin,'API twin untouched']]){
      const a=(await detail(`accounts/${id}`,id)).attributes;
      assert.equal(a.name,`${r.prefix} ${label}`);assert.equal(a.type,'asset');assert.equal(a.currency_code,'PHP');assert.equal(cents(a.virtual_balance),0n);
    }
    const rev=(await detail(`accounts/${r.revenue}`,r.revenue)).attributes;
    assert.equal(rev.name,`${r.prefix} revenue`);assert.equal(rev.type,'revenue');
    const corr=(await detail('accounts/376','376')).attributes;assert.equal(corr.type,'reconciliation');assert.equal(corr.currency_code,'PHP');
    emit('IDENTITY',{verified:true});
  }catch{emit('INCOMPLETE',{label:'identity',reason:'Recorded disposable identities not verified'});return {incomplete:1,mismatches:0,flag,storedTitle,titleForm,writes:0,disposition:'identity-blocked'};}
  for(const expected of before.groups){
    await step(`group ${expected.id}`,async()=>{
      const row=await detail(`transactions/${expected.id}`,expected.id), actual=groupView(row);
      const s=expected.transactions[0], journal=s.transaction_journal_id;
      // Establish the recorded journal and parties before logging synthetic detail.
      assert.equal(actual.transactions.length,1);const a=actual.transactions[0];
      assert.equal(a.transaction_journal_id,journal);assert.equal(a.source_id,s.source_id);assert.equal(a.destination_id,s.destination_id);
      details.set(expected.id,row);
      const diff=differences(expected,actual);
      emit('GROUP',{id:expected.id,title:title(row),view:actual,differencesFromBefore:diff});
      if(expected.id===r.twinGroup){
        flag=typeof a.reconciled==='boolean'?a.reconciled:null;
        titleForm=!title(row).present?'missing':row.attributes.group_title===null?'null':row.attributes.group_title===''?'empty':'other';
        storedTitle=titleForm==='null'?'original':titleForm==='empty'?'normalized':'unexpected';
        check('twin flag is boolean',flag!==null);check('twin title explicitly null or empty',['null','empty'].includes(titleForm));
        // Diagnostic classification only. Original probe remains strict.
        check('twin other recorded fields unchanged',diff.every(p=>p==='/group_title'||p==='/transactions/0/reconciled'));
        emit('TWIN COMPARISON',{flag,titleForm,differencesFromPutResponse:differences(response,actual)});
      }else{check(`group ${expected.id} recorded fields unchanged`,diff.length===0&&title(row).present);}
    });
    await step(`journal ${expected.transactions[0].transaction_journal_id}`,async()=>{
      const row=details.get(expected.id);assert.ok(row);
      const journal=await detail(`transaction-journals/${expected.transactions[0].transaction_journal_id}`,expected.id);
      const diff=differences(full(row),full(journal));
      emit('JOURNAL COMPARISON',{group:expected.id,title:title(journal),differencesFromGroup:diff});check(`journal ${expected.id} detail agrees`,diff.length===0);
    });
  }
  for(const entry of before.balances){const balances={};
    for(const [day,expected] of Object.entries(entry.balances))await step(`account ${entry.id} dated ${day}`,async()=>{
      const a=(await detail(`accounts/${entry.id}?date=${day}`,entry.id)).attributes;
      assert.equal(a.name,`${r.prefix} ${entry.id===r.native?'native shortfall':'API twin untouched'}`);assert.equal(a.type,'asset');assert.equal(a.currency_code,'PHP');assert.equal(cents(a.virtual_balance),0n);
      balances[day]=a.current_balance;check(`balance ${entry.id} ${day}`,cents(a.current_balance)===cents(expected));
    });observedBalances.push({id:entry.id,balances});
  }
  emit('BALANCES',{before:before.balances,after:observedBalances});
  for(const [path,ids] of [[`accounts/${r.native}/transactions`,[r.nativeGroup,'292']],[`accounts/${r.twin}/transactions`,[r.twinGroup]],['transactions',null]])await step(`list ${path}`,async()=>{
    const rows=await list(path,true);
    if(ids)check(`${path} membership`,equal(sorted(rows.map(x=>x.id)),sorted(ids)));
    else{globalGroupCount=rows.length;check('global group count',rows.length===before.globalGroupCount);}
    for(const id of ids??before.groups.map(g=>g.id)){
      const row=rows.find(g=>g.id===id),detailRow=details.get(id);
      const matches=Boolean(row&&detailRow&&equal(groupView(row),groupView(detailRow))&&equal(title(row),title(detailRow)));
      emit('LIST DETAIL',{path,id,found:Boolean(row),matches,...(row?{title:title(row)}:{})});check(`${path} group ${id} agrees`,matches);
    }
    emit('LIST RESULT',{path,count:rows.length,...(ids?{ids:rows.map(x=>x.id)}:{})});
  });
  for(const expected of before.associations){const result={id:expected.id};const g=before.groups.find(g=>g.id===expected.id);
    for(const [key,path] of [['links',`transaction-journals/${g.transactions[0].transaction_journal_id}/links`],['goalEvents',`transactions/${expected.id}/piggy-bank-events`]])await step(path,async()=>{result[key]=(await list(path)).length;check(path,result[key]===expected[key]);});
    observedAssociations.push(result);
  }
  emit('ASSOCIATIONS',{before:before.associations,after:observedAssociations});
  await step('final identity',guard);
  const disposition=incomplete||mismatches?'review-other-differences':flag===true?(titleForm==='null'?'set-observed-title-original':'set-observed-title-normalized'):flag===false?'flag-not-set-on-read-back':'review-unknown';
  emit('LIMITS',{fullPreWriteAttributesRetained:false,globalBeforeListRetained:false,globalCountOnly:true,atomicSnapshot:false,backendStorageInspected:false,unsetTested:false,writeAuthorization:false});
  return {incomplete,mismatches,flag,storedTitle,titleForm,globalGroupCount,writes:0,disposition};
}
