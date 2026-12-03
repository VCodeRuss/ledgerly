// M3.0 follow-up: read-only, on the successful owner-observed synthetic run.
import assert from 'node:assert/strict';
import { cents } from './seed.mjs';
import { reportDay } from './audit-contract.mjs';
import { groupView, statement } from './reconciliation-contract.mjs';
import { collectProbeList } from './transaction-links-contract.mjs';

export const reference=Object.freeze({prefix:'Parity M30 613f1f231c',native:'374',twin:'375',revenue:'373',nativeGroup:'290',twinGroup:'291',nativeJournal:'301',twinJournal:'302'});
const idOk=id=>typeof id==='string'&&/^[1-9]\d*$/.test(id);
const success=r=>r.status>=200&&r.status<300;
const touches=s=>s.source_id===reference.native||s.destination_id===reference.native;
const dates=`start=${statement.start}&end=${statement.end}`;
// No caller-controlled method/body. The harness also wraps the underlying clients as GET-only.
export async function discoverReconciliation(get,{log=console.log,guard}={}){
  assert.equal(typeof guard,'function','Disposable guard required');
  const emit=(label,value)=>log(`${label} ${JSON.stringify(value)}`);
  async function detail(path,id){const r=await get(path);assert.ok(success(r)&&r.data?.data?.id===id,`Required detail unavailable: ${path}`);return r.data.data;}
  async function verifyFixture(){
    const result={};
    for(const [id,label,groupId,journal,flag,ending,description] of [
      [reference.native,'native shortfall',reference.nativeGroup,reference.nativeJournal,true,'110.00','native deposit'],
      [reference.twin,'API twin untouched',reference.twinGroup,reference.twinJournal,false,'100.00','twin deposit']]){
      const balances={};
      for(const [day,expected] of [[statement.start,'0.00'],[statement.before,'100.00'],[statement.end,ending],[statement.after,ending]]){
        const {attributes:a}=await detail(`accounts/${id}?date=${day}`,id);
        assert.ok(a.name===`${reference.prefix} ${label}`&&a.type==='asset'&&a.currency_code==='PHP'&&cents(a.virtual_balance)===0n,'Reference account identity mismatch');
        assert.equal(cents(a.current_balance),cents(expected),'Reference dated balance changed');balances[day]=a.current_balance;
      }
      const group=groupView(await detail(`transactions/${groupId}`,groupId));
      assert.equal(group.transactions.length,1,'Reference deposit group changed');
      const s=group.transactions[0];
      assert.ok(s.transaction_journal_id===journal&&s.source_id===reference.revenue&&s.destination_id===id&&s.type==='deposit'&&s.currency_code==='PHP'&&s.date===statement.depositDate&&s.reconciled===flag&&s.description===`${reference.prefix} ${description}`&&s.notes===`${reference.prefix} notes ${description}`&&cents(s.amount)===10000n,'Reference deposit changed');
      result[id]={balances,group};
    }
    const r=await detail(`accounts/${reference.revenue}`,reference.revenue);
    assert.ok(r.attributes.name===`${reference.prefix} revenue`&&r.attributes.type==='revenue','Reference revenue identity mismatch');
    return result;
  }
  await guard();const before=await verifyFixture();emit('REFERENCE BEFORE',before);
  const candidates=new Map(),observations=[];let incomplete=0;
  // Existing collector handles journal-count pagination. Alias only the list path so
  // its group-fragment handling is retained; detail GETs stay unchanged.
  async function list(label,path,query=''){
    const metadata=[];
    try{
      const result=await collectProbeList(async p=>{
        if(p.startsWith('transactions?'))return get(`${path}?${query?query+'&':''}${p.slice('transactions?'.length)}`);
        assert.match(p,/^transactions\/[1-9]\d*$/);return get(p);
      },'transactions',v=>metadata.push(v));
      const basis=metadata.find(v=>Object.hasOwn(v,'countBasis'));
      if(!result.rows||!['rows','journals'].includes(basis?.countBasis)){
        incomplete++;emit('LIST INCOMPLETE',{label,status:result.status,countBasis:basis?.countBasis??null});return;
      }
      const related=[];
      for(const row of result.rows){const group=groupView(row);const matches=group.transactions.filter(touches);if(!matches.length)continue;
        related.push({groupId:group.id,journals:matches.map(s=>({id:s.transaction_journal_id,type:s.type,amount:s.amount,currency:s.currency_code,date:s.date,sourceId:s.source_id,destinationId:s.destination_id}))});
        for(const s of matches){if(s.transaction_journal_id===reference.nativeJournal)continue;
          const key=s.transaction_journal_id,existing=candidates.get(key);
          if(existing){assert.equal(existing.groupId,group.id,'Candidate journal belongs to different group');assert.deepEqual(existing.split,s,'Candidate differs between lists');existing.via.push(label);}
          else candidates.set(key,{groupId:group.id,split:s,via:[label]});
        }
      }
      const resultView={label,status:result.status,countBasis:basis.countBasis,total:basis.reportedTotal,related};observations.push(resultView);emit('LIST',resultView);
    }catch{incomplete++;emit('LIST INCOMPLETE',{label,reason:'Transport, pagination or candidate consistency failure'});}
  }
  const account=`accounts/${reference.native}/transactions`;
  for(const type of [null,'all','reconciliation','special','deposit','withdrawal'])await list(`account ${type??'default'}`,account,`${dates}${type?'&type='+type:''}`);
  for(const type of ['all','reconciliation','special'])await list(`global ${type}`,'transactions',`${dates}&type=${type}`);
  await list('currency reconciliation','currencies/PHP/transactions',`${dates}&type=reconciliation`);
  // Report only identified candidates touching the synthetic account, never other transaction bodies.
  let verified=0;
  for(const [journal,c] of candidates){
    try{
      const group=groupView(await detail(`transactions/${c.groupId}`,c.groupId));
      const s=group.transactions.find(t=>t.transaction_journal_id===journal);
      assert.deepEqual(s,c.split,'Candidate list/detail mismatch');
      assert.ok(group.transactions.every(touches),'Unexpected unrelated group sibling');
      emit('CANDIDATE GROUP',{groupId:c.groupId,journalId:journal,split:s,via:c.via});
      const byJournal=await get(`transaction-journals/${journal}`);
      let journalMatches=false;
      if(success(byJournal)&&byJournal.data?.data?.id===c.groupId){const g=groupView(byJournal.data.data);journalMatches=g.transactions.some(t=>t.transaction_journal_id===journal&&JSON.stringify(t)===JSON.stringify(s));}
      const parties=[];
      for(const id of new Set([s.source_id,s.destination_id])){assert.ok(idOk(id),'Invalid candidate account identity');const {attributes:a}=await detail(`accounts/${id}`,id);parties.push({id,type:a.type,currency_code:a.currency_code});}
      const delta=s.destination_id===reference.native&&s.source_id!==reference.native?cents(s.amount):s.source_id===reference.native&&s.destination_id!==reference.native?-cents(s.amount):0n;
      const correctionMatches=s.type==='reconciliation'&&s.currency_code==='PHP'&&reportDay(s.date,'Asia/Manila')===statement.end&&delta===1000n&&parties.some(p=>p.id!==reference.native&&['reconciliation','reconciliation account'].includes(String(p.type).toLowerCase()));
      emit('CANDIDATE',{groupId:c.groupId,journalId:journal,via:c.via,split:s,parties,groupSplitCount:group.transactions.length,journalDetailStatus:byJournal.status,journalMatches,deltaCents:String(delta),correctionMatches});
      if(correctionMatches&&journalMatches&&group.transactions.length===1)verified++;
    }catch{incomplete++;emit('CANDIDATE INCOMPLETE',{groupId:c.groupId,journalId:journal,reason:'Detail, identity, amount or party verification failed'});}
  }
  // This is a post-action observation, not a pre/post reporting comparison.
  const ordinary={};for(const label of ['account deposit','account withdrawal']){
    const result=observations.find(o=>o.label===label);ordinary[label]=result?result.related.flatMap(g=>g.journals).map(s=>({id:s.id,type:s.type,amount:s.amount,currency:s.currency})):null;
  }emit('ORDINARY FILTER OBSERVATION',ordinary);
  let summary;try{summary=await get(`summary/basic?${dates}&currency_code=PHP`);}catch{summary={status:null,data:null};}
  emit('POST-ACTION SUMMARY',{status:summary.status,values:Object.fromEntries(Object.entries(summary.data??{}).filter(([k,v])=>/^(earned|spent|balance|net-worth)-in-PHP$/i.test(k)&&v?.currency_code==='PHP').map(([k,v])=>[k,{monetary_value:v.monetary_value,currency_code:v.currency_code}])),limitation:'No pre-action summary captured; reporting impact not established'});
  await guard();const after=await verifyFixture();assert.deepEqual(after,before,'Reference changed during discovery');
  emit('DISCOVERY RESULT',{candidateCount:candidates.size,verifiedCorrections:verified,incompleteQueries:incomplete,referenceUnchanged:true,reportingImpact:'not established',writes:0});
  log(verified===1&&candidates.size===1&&incomplete===0?'OBSERVED: One native correction identified; REST write feasibility remains NOT RUN.':'REVIEW: Correction discovery incomplete or ambiguous; no write or retry authorized.');
  return {incomplete:verified===1&&candidates.size===1&&incomplete===0?0:1};
}
