// M3.0 stage 3b. One reviewed synthetic journal, one unset attempt, no production policy changes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { cents } from './seed.mjs';
import { byJournal } from './edit-preservation-contract.mjs';
import { groupView } from './reconciliation-contract.mjs';
import { recordedGroups } from './reconciliation-flags.mjs';
import { reference as r } from './reconciliation-discovery.mjs';
import { readInterruptedEvidence } from './reconciliation-flag-recovery.mjs';
import { collectProbeList } from './transaction-links-contract.mjs';
export const unsetReport='reconciliation-flag-unset-613f1f231c.md';
export const unsetMarker='reconciliation-flag-unset-613f1f231c.attempt';
const sha=text=>createHash('sha256').update(text).digest('hex');
export function reviewedUnsetEvidence(prior,marker,recovery){
  const evidence=readInterruptedEvidence(prior,marker);
  const text=recovery.replace(/\r\n/g,'\n');
  assert.equal(sha(text),'8b5123623473669ee433153b049d83d81f93c502514f3de1be69593c6d0f1249','Recovery report differs from reviewed evidence');
  const lines=text.split('\n').filter(x=>x.startsWith('RECOVERY RESULT '));assert.equal(lines.length,1);
  const result=JSON.parse(lines[0].slice('RECOVERY RESULT '.length));
  assert.ok(result.complete&&result.fixtureBefore&&result.fixtureAfter&&result.priorRetained&&result.flag===true&&result.titleForm==='empty'&&result.writes===0&&result.incomplete===0&&result.mismatches===0);
  return evidence;
}
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
const hash=value=>sha(JSON.stringify(canonical(value)));
const sorted=rows=>[...rows].sort((a,b)=>a.id.localeCompare(b.id));
function full(row,{crossEndpoint=false}={}){
  assert.ok(row?.attributes&&typeof row.id==='string');
  const attributes=structuredClone(row.attributes);
  if(crossEndpoint||row.id===r.twinGroup)delete attributes.updated_at;
  if(Object.hasOwn(attributes,'transactions'))attributes.transactions=[...byJournal(attributes.transactions).values()].sort((a,b)=>a.transaction_journal_id.localeCompare(b.transaction_journal_id));
  return {id:row.id,attributes};
}
function expectedGroup(flag,title){const g=structuredClone(recordedGroups[1]);g.group_title=title;g.transactions[0].reconciled=flag;return g;}
function verifyTwin(row,flag,title){assert.ok(Object.hasOwn(row.attributes,'group_title'));assert.ok(['',null].includes(title));assert.equal(row.attributes.group_title,title);assert.deepEqual(groupView(row),expectedGroup(flag,title));}
export function unsetPayload(row){
  verifyTwin(row,true,'');const [s]=row.attributes.transactions;
  const keys=['transaction_journal_id','type','date','amount','description','order','currency_id','source_id','destination_id','notes'];
  for(const k of keys)assert.ok(Object.hasOwn(s,k));
  return {group_title:'',apply_rules:false,fire_webhooks:false,transactions:[{...Object.fromEntries(keys.map(k=>[k,s[k]])),reconciled:false}]};
}
export function guardedUnsetTransport(direct,claimed){let writes=0;return (path,method='GET',body)=>{
  if(method==='GET'&&body===undefined)return direct(path,'GET');
  assert.ok(method==='PUT'&&path===`transactions/${r.twinGroup}`&&claimed()&&writes===0,'Unset transport refused');
  const expected=unsetPayload({id:r.twinGroup,attributes:{group_title:'',transactions:expectedGroup(true,'').transactions}});
  assert.deepEqual(body,expected,'Unset payload differs from reviewed candidate');writes++;return direct(path,'PUT',body);
};}
function changedTwin(row,title){const x=structuredClone(row);x.attributes.group_title=title;x.attributes.transactions[0].reconciled=false;return x;}
export async function probeFlagUnset(raw,{evidence,guard,claim,log=console.log}={}){
  assert.equal(typeof guard,'function');assert.equal(typeof claim,'function');assert.deepEqual(evidence.before.groups,recordedGroups);
  const emit=(label,x)=>log(`${label} ${JSON.stringify(x)}`);
  let attempts=0,checkpoint='identity',before=null,after=null,response=null,status=null,transportError=false,comparison=null;
  const get=path=>raw(path,'GET');
  async function detail(path,id){checkpoint=path;const x=await get(path);emit('GET',{path,status:x.status});assert.equal(x.status,200);assert.equal(x.data?.data?.id,id);assert.ok(x.data.data.attributes);return x.data.data;}
  async function list(path,grouped=false){checkpoint=path;let basis;const x=await collectProbeList(grouped?p=>get(p.startsWith('transactions?')?`${path}?type=all&${p.slice('transactions?'.length)}`:p):get,grouped?'transactions':path,m=>{if(Object.hasOwn(m,'countBasis'))basis=m.countBasis;emit('PAGE',{...m,path});});assert.ok(x.rows&&['rows','journals'].includes(basis));return sorted(x.rows);}
  async function snapshot(label,initial){
    await guard();const accounts=[],details=[],lists=[],associations=[];
    // Verify synthetic account identities before retaining any attributes.
    for(const entry of evidence.before.balances){for(const [date,balance] of Object.entries(entry.balances)){
      const row=await detail(`accounts/${entry.id}?date=${date}`,entry.id),a=row.attributes;
      assert.equal(a.name,`${r.prefix} ${entry.id===r.native?'native shortfall':'API twin untouched'}`);assert.equal(a.type,'asset');assert.equal(a.currency_code,'PHP');assert.equal(cents(a.virtual_balance),0n);emit(label+' ACCOUNT',{date,row:full(row)});if(initial)assert.equal(cents(a.current_balance),cents(balance));accounts.push({date,row:full(row)});
    }}
    const rev=await detail(`accounts/${r.revenue}`,r.revenue);assert.equal(rev.attributes.name,`${r.prefix} revenue`);assert.equal(rev.attributes.type,'revenue');accounts.push({row:full(rev)});
    const corr=await detail('accounts/376','376');assert.equal(corr.attributes.type,'reconciliation');assert.equal(corr.attributes.currency_code,'PHP');accounts.push({row:full(corr)});
    for(const g of recordedGroups){const row=await detail(`transactions/${g.id}`,g.id);
      const observed=row.attributes.transactions;assert.equal(observed?.length,1);assert.equal(observed[0].transaction_journal_id,g.transactions[0].transaction_journal_id);assert.equal(observed[0].source_id,g.transactions[0].source_id);assert.equal(observed[0].destination_id,g.transactions[0].destination_id);emit(label+' GROUP',full(row));
      if(g.id===r.twinGroup){const s=row.attributes.transactions;assert.equal(s?.length,1);assert.equal(typeof s[0].reconciled,'boolean');if(initial)verifyTwin(row,true,'');else{assert.ok(Object.hasOwn(row.attributes,'group_title'));assert.ok(['',null].includes(row.attributes.group_title));}}
      else{assert.ok(Object.hasOwn(row.attributes,'group_title'));if(initial)assert.deepEqual(groupView(row),g);}
      const journal=await detail(`transaction-journals/${g.transactions[0].transaction_journal_id}`,g.id);assert.deepEqual(full(row,{crossEndpoint:true}),full(journal,{crossEndpoint:true}));details.push(full(row));
      for(const path of [`transaction-journals/${g.transactions[0].transaction_journal_id}/links`,`transactions/${g.id}/piggy-bank-events`]){const rows=await list(path);if(initial)assert.equal(rows.length,0);associations.push({path,rows:rows.map(row=>({id:row.id,hash:hash(row)}))});}
    }
    for(const [path,ids] of [[`accounts/${r.native}/transactions`,[r.nativeGroup,'292']],[`accounts/${r.twin}/transactions`,[r.twinGroup]],['transactions',null]]){
      const rows=await list(path,true);if(initial){if(ids)assert.deepEqual(rows.map(x=>x.id),[...ids].sort());else assert.equal(rows.length,evidence.before.globalGroupCount);}
      for(const g of details){if(!ids||ids.includes(g.id)){const row=rows.find(x=>x.id===g.id);assert.ok(row);assert.deepEqual(groupView(row),groupView(g));assert.ok(Object.hasOwn(row.attributes,'group_title'));}}
      lists.push({path,groups:rows.map(row=>full(row))});
    }
    const snap={accounts,details,associations,lists};
    // Complete returned attributes for reference groups/accounts, per-row canonical hashes for lists.
    // No unrelated transaction contents or raw HTTP bodies exported.
    emit(label,{accounts,details,associations,lists:lists.map(l=>({path:l.path,groups:l.groups.map(g=>({id:g.id,journals:g.attributes.transactions.map(s=>s.transaction_journal_id),hash:hash(g)}))}))});
    return snap;
  }
  try{
    before=await snapshot('BEFORE',true);
    const twin=before.details.find(g=>g.id===r.twinGroup),body=unsetPayload(twin);
    checkpoint='freshness';await guard();const fresh=await detail(`transactions/${r.twinGroup}`,r.twinGroup);assert.deepEqual(full(fresh),twin);assert.deepEqual(full(await detail(`transaction-journals/${r.twinJournal}`,r.twinGroup)),twin);
    checkpoint='claim';await claim();emit('SUBMIT',{path:`transactions/${r.twinGroup}`,body});attempts=1;
    try{const x=await raw(`transactions/${r.twinGroup}`,'PUT',body);status=x.status;emit('HTTP',{status,validationKeys:Object.keys(x.data?.errors??{}).filter(k=>/^[a-zA-Z0-9_.-]{1,100}$/.test(k))});
      const row=x.data?.data;if(row?.id===r.twinGroup&&row.attributes?.transactions?.length===1&&row.attributes.transactions[0].transaction_journal_id===r.twinJournal&&row.attributes.transactions[0].source_id===r.revenue&&row.attributes.transactions[0].destination_id===r.twin){response=full(row);emit('PUT RESPONSE',response);}
    }catch{transportError=true;emit('TRANSPORT',{uncertain:true});}
    // Always attempt GET-only read-back after a submitted write, including failed or uncertain responses.
    after=await snapshot('AFTER',false);
    const current=after.details.find(g=>g.id===r.twinGroup),title=current.attributes.group_title;
    const expected=structuredClone(before);expected.details=expected.details.map(g=>g.id===r.twinGroup?changedTwin(g,title):g);expected.lists=expected.lists.map(l=>({...l,groups:l.groups.map(g=>g.id===r.twinGroup?changedTwin(g,title):g)}));
    const listChanges=expected.lists.map((l,i)=>{const actual=new Map(after.lists[i].groups.map(g=>[g.id,g]));return {path:l.path,changed:l.groups.filter(g=>!equal(g,actual.get(g.id))).map(g=>g.id),added:after.lists[i].groups.filter(g=>!l.groups.some(x=>x.id===g.id)).map(g=>g.id)};});
    comparison={flag:current.attributes.transactions[0].reconciled,titleForm:title===''?'empty':'null',titleExact:title==='',responseMatches:equal(response,expected.details.find(g=>g.id===r.twinGroup)),detailsMatch:equal(after.details,expected.details),accountsMatch:equal(after.accounts,expected.accounts),associationsMatch:equal(after.associations,expected.associations),listsMatch:equal(after.lists,expected.lists),listChanges};emit('COMPARISON',comparison);
    await guard();
    const complete=status===200&&!transportError&&comparison.flag===false&&comparison.responseMatches&&comparison.detailsMatch&&comparison.accountsMatch&&comparison.associationsMatch&&comparison.listsMatch;
    return {attempts,status,transportError,comparison,complete,incomplete:complete?0:1};
  }catch{emit('INCOMPLETE',{checkpoint,reason:'Identity, evidence, freshness, shape or preservation check failed; no retry'});return {attempts,status,transportError,comparison,complete:false,incomplete:1};}
}
