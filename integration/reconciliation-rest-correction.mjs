// Stages 5a/5d: one direction-specific candidate POST on fresh ordinary fixtures.
const isNegative=ctx=>ctx.scenario==='negative';
const counterpartKey=ctx=>isNegative(ctx)?'destination_id':'source_id';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { cents } from './seed.mjs';
import { groupView } from './reconciliation-contract.mjs';
import { collectProbeList } from './transaction-links-contract.mjs';
const idPattern=/^[1-9]\d*$/;
const days=['2025-06-01','2025-06-29','2025-06-30','2025-07-01'];
const sort=xs=>[...xs].sort((a,b)=>a.id.localeCompare(b.id));
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const pick=(v,keys)=>Object.fromEntries(keys.map(k=>[k,v[k]]));
const errors=r=>Object.keys(r?.data?.errors??{}).filter(k=>/^[A-Za-z0-9_.-]{1,100}$/.test(k));
async function completeList(raw,path,query=''){
  let basis;const alias=path==='transactions'||path.endsWith('/transactions')?'transactions':path;
  const r=await collectProbeList(p=>raw(p.startsWith(alias+'?')?path+'?'+(query?query+'&':'')+p.slice(alias.length+1):p,'GET'),alias,m=>{if(Object.hasOwn(m,'countBasis'))basis=m;});
  assert.ok(r.rows&&['rows','journals'].includes(basis?.countBasis),'Incomplete list');return r.rows;
}
export async function prepareCorrectionFixture(raw,{nonce,guard,log=console.log,scenario='positive'}){
  assert.match(nonce,/^[a-f0-9]{10}$/);assert.ok(['positive','negative'].includes(scenario));await guard();const prefix=`Parity M30 ${nonce}`;
  const accounts=new Set(),groups=new Set(),journals=new Set();
  for(const type of ['all','special'])for(const row of await completeList(raw,'accounts',`type=${type}`))accounts.add(row.id);
  for(const type of ['all','special','reconciliation'])for(const row of await completeList(raw,'transactions',`type=${type}`)){const g=groupView(row);groups.add(g.id);for(const j of g.transactions)journals.add(j.transaction_journal_id);}
  const currencies=(await completeList(raw,'currencies')).filter(r=>r.attributes.code==='PHP'&&r.attributes.enabled===true&&r.attributes.decimal_places===2);
  assert.equal(currencies.length,1);const currencyId=currencies[0].id;assert.match(currencyId,idPattern);
  async function create(path,body,ids,label){await guard();const r=await raw(path,'POST',body);log('REST SETUP '+JSON.stringify({path,label,status:r.status,validationKeys:errors(r)}));assert.ok(r.status>=200&&r.status<300);const id=r.data?.data?.id;assert.match(id,idPattern);assert.ok(!ids.has(id));ids.add(id);const d=await raw(`${path}/${id}`,'GET');assert.equal(d.status,200);assert.equal(d.data?.data?.id,id);return d.data.data;}
  async function account(label,type){const name=`${prefix} ${label}`;const row=await create('accounts',{name,type,active:true,...(type==='asset'?{account_role:'defaultAsset',currency_code:'PHP',virtual_balance:'0.00',include_net_worth:false}:{})},accounts,label);assert.equal(row.attributes.name,name);assert.equal(row.attributes.type,type);if(type==='asset'){assert.equal(row.attributes.currency_code,'PHP');assert.equal(cents(row.attributes.virtual_balance),0n);}return {id:row.id,name};}
  const revenue=await account('REST revenue','revenue'),native=await account('REST target','asset'),twin=await account('REST twin','asset');
  async function deposit(asset,label){const t={type:'deposit',date:'2025-06-15T12:00:00+08:00',amount:'100.00',currency_code:'PHP',description:`${prefix} ${label}`,source_id:revenue.id,destination_id:asset.id,reconciled:false,notes:`${prefix} notes ${label}`};const row=await create('transactions',{apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,transactions:[t]},groups,label);const g=groupView(row);assert.equal(g.transactions.length,1);const j=g.transactions[0];assert.match(j.transaction_journal_id,idPattern);assert.ok(!journals.has(j.transaction_journal_id));journals.add(j.transaction_journal_id);for(const k of Object.keys(t))if(k!=='amount')assert.equal(j[k],t[k]);assert.equal(cents(j.amount),10000n);assert.equal(j.currency_id,currencyId);return g;}
  return {nonce,scenario,native,twin,currencyId,groups:sort([await deposit(native,'REST target deposit'),await deposit(twin,'REST twin deposit')])};
}
export function correctionPayload(ctx){
  assert.ok([undefined,'positive','negative'].includes(ctx.scenario));assert.match(ctx.nonce,/^[a-f0-9]{10}$/);assert.match(ctx.native.id,idPattern);assert.match(ctx.twin.id,idPattern);assert.notEqual(ctx.native.id,ctx.twin.id);assert.match(ctx.currencyId,idPattern);
  return {apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,transactions:[{type:'reconciliation',date:'2025-06-30T00:00:00+08:00',order:0,amount:'10.00',currency_id:ctx.currencyId,description:`Parity M30 ${ctx.nonce} REST correction (June 1st, 2025 to June 30th, 2025)`,[isNegative(ctx)?'source_id':'destination_id']:ctx.native.id,reconciled:true}]};
}
export function singleCorrectionTransport(raw,ctx,claimed){let attempts=0;return (path,method='GET',body)=>{
  if(method==='GET'&&body===undefined)return raw(path,'GET');
  assert.ok(path==='transactions'&&method==='POST'&&attempts===0&&claimed(),'Correction transport refused');assert.deepEqual(body,correctionPayload(ctx),'Candidate payload drift');attempts++;return raw(path,method,body);
};}
export function candidateMatches(group,ctx){
  if(group.transactions.length!==1||![null,''].includes(group.group_title))return false;
  const s=group.transactions[0],expected=correctionPayload(ctx).transactions[0];
  return Object.keys(expected).filter(k=>k!=='amount').every(k=>s[k]===expected[k])&&cents(s.amount)===1000n&&s.currency_code==='PHP'&&idPattern.test(s[counterpartKey(ctx)])&&s[counterpartKey(ctx)]!==ctx.native.id&&s[counterpartKey(ctx)]!==ctx.twin.id&&s.source_type===(isNegative(ctx)?'Asset account':'Reconciliation account')&&s.destination_type===(isNegative(ctx)?'Reconciliation account':'Asset account')&&s.foreign_amount===null&&s.foreign_currency_id===null&&s.foreign_currency_code===null&&s.notes===null&&s.category_id===null&&s.budget_id===null&&s.bill_id===null&&Array.isArray(s.tags)&&s.tags.length===0&&s.internal_reference===null&&s.external_id===null&&s.external_url===null;
}
// Snapshots are sequential, not an atomic database read. Unrelated list views are hashed.
export function compareSnapshots(before,after,ctx,status,responseId){
  const beforeIds=new Set(before.groups.map(g=>g.id)),beforeJournals=new Set(before.groups.flatMap(g=>g.journals));
  const added=after.groups.filter(g=>!beforeIds.has(g.id));
  const oldGroups=after.groups.filter(g=>beforeIds.has(g.id));
  const existingMatch=equal(before.groups,oldGroups)&&equal(before.details,after.details)&&equal(before.associations,after.associations)&&before.primary===after.primary;
  const unchanged=existingMatch&&equal(before.accounts,after.accounts)&&added.length===0&&equal(before.balances,after.balances)&&equal(before.surfaces,after.surfaces);
  const candidate=added.length===1?after.candidate:null;
  const candidateIdentity=!!candidate&&candidate.view.id===added[0].id&&added[0].journals.length===1&&!beforeJournals.has(added[0].journals[0]);
  const balanceMatch=equal(before.balances.map(b=>({...b,amount:(cents(b.amount)+(b.id===ctx.native.id&&b.day>='2025-06-30'?(isNegative(ctx)?-1000n:1000n):0n)).toString()})),after.balances.map(b=>({...b,amount:cents(b.amount).toString()})));
  const expectedSurfaces=before.surfaces.map(s=>({label:s.label,groups:s.groups}));
  const stripped=after.surfaces.map(s=>({label:s.label,groups:s.groups.filter(g=>g.id!==candidate?.view.id)}));
  const required=['statement:reconciliation','statement:special','currency:reconciliation',`asset:${ctx.native.id}:all`];
  const surfacesMatch=equal(expectedSurfaces,stripped)&&!!candidate&&required.every(label=>after.surfaces.find(s=>s.label===label)?.groups.some(g=>g.id===candidate.view.id))&&after.surfaces.filter(s=>s.label.startsWith(`asset:${ctx.twin.id}:`)).every(s=>!s.groups.some(g=>g.id===candidate.view.id));
  const newAccounts=after.accounts.filter(a=>!before.accounts.some(b=>b.id===a.id));
  const accountMatch=!!candidate&&newAccounts.length===1&&newAccounts[0].id===candidate.view.transactions[0][counterpartKey(ctx)]&&newAccounts[0].type==='reconciliation'&&newAccounts[0].currency_code==='PHP'&&newAccounts[0].name===`${ctx.native.name} reconciliation (PHP)`&&equal(before.accounts,after.accounts.filter(a=>a.id!==newAccounts[0].id))&&equal(candidate.party,newAccounts[0]);
  const matches=accountMatch&&!!candidate&&candidateIdentity&&candidateMatches(candidate.view,ctx)&&candidate.journalMatches&&candidate.links===0&&candidate.goalEvents===0&&existingMatch&&balanceMatch&&surfacesMatch;
  const disposition=status===422&&responseId===null&&unchanged?'rejected-confirmed-unchanged':status>=200&&status<300&&responseId===candidate?.view.id&&matches?'accepted-candidate':'uncertain-or-mismatch';
  return {disposition,existingMatch,unchanged,added:added.map(g=>g.id),candidateIdentity,balanceMatch,surfacesMatch,accountMatch,matches};
}
export async function probeRestCorrection(raw,{ctx,guard,log=console.log,claim}={}){
  assert.equal(typeof guard,'function');assert.equal(typeof claim,'function');
  const emit=(label,x)=>log(`${label} ${JSON.stringify(x)}`);let checkpoint='preflight',attempts=0,status=null,responseId=null,comparison=null,claimed=false;
  const send=singleCorrectionTransport(raw,ctx,()=>claimed);
  async function detail(path,id){checkpoint=path;const r=await send(path);assert.equal(r.status,200);const row=r.data?.data;assert.equal(row?.id,id);assert.ok(row.attributes);return row;}
  async function list(path,query=''){
    checkpoint=path+'?'+query;let basis;const alias=path==='transactions'||path.endsWith('/transactions')?'transactions':path;
    const r=await collectProbeList(p=>send(p.startsWith(alias+'?')?path+'?'+(query?query+'&':'')+p.slice(alias.length+1):p),alias,m=>{if(Object.hasOwn(m,'countBasis'))basis=m;});
    assert.ok(r.rows&&['rows','journals'].includes(basis?.countBasis),'Incomplete list');return r.rows;
  }
  async function snapshot(label,before){
    const details=[],associations=[],balances=[],surfaces=[],union=new Map();
    for(const expected of ctx.groups){const r=await detail(`transactions/${expected.id}`,expected.id);const view=groupView(r);emit('REST GROUP DETAIL',{label,id:r.id,attributes:r.attributes});assert.deepEqual(view,expected,'Fixture group changed');details.push({id:r.id,attributes:r.attributes});for(const j of view.transactions){const jr=await detail(`transaction-journals/${j.transaction_journal_id}`,r.id);assert.deepEqual(groupView(jr),view);associations.push({journal:j.transaction_journal_id,links:(await list(`transaction-journals/${j.transaction_journal_id}/links`)).length});}associations.push({group:r.id,events:(await list(`transactions/${r.id}/piggy-bank-events`)).length});}
    assert.ok(associations.every(x=>(x.links??x.events)===0));
    for(const a of [ctx.native,ctx.twin])for(const day of days){const row=await detail(`accounts/${a.id}?date=${day}`,a.id);assert.equal(row.attributes.name,a.name);assert.equal(row.attributes.type,'asset');assert.equal(row.attributes.currency_code,'PHP');cents(row.attributes.current_balance);balances.push({id:a.id,day,amount:row.attributes.current_balance});}
    const accountUnion=new Map();for(const type of ['all','special'])for(const row of await list('accounts',`type=${type}`)){const v={id:row.id,...pick(row.attributes,['name','type','currency_code','active'])};if(accountUnion.has(row.id))assert.deepEqual(accountUnion.get(row.id),v);accountUnion.set(row.id,v);}
    for(const [a,type] of [[ctx.native,'asset'],[ctx.twin,'asset']]){const row=accountUnion.get(a.id);assert.ok(row&&row.name===a.name&&row.type===type&&row.currency_code==='PHP');}if(!before)assert.ok(![...accountUnion.values()].some(a=>a.name===`${ctx.native.name} reconciliation (PHP)`),'Unexpected existing counterpart');
    const primaryResponse=await send('currencies/primary');assert.equal(primaryResponse.status,200);const primary=primaryResponse.data?.data?.attributes?.code;assert.ok(typeof primary==='string');
    const routes=[...['all','reconciliation','special'].map(t=>[`global:${t}`,'transactions',`type=${t}`]),...['all','reconciliation','special'].map(t=>[`statement:${t}`,'transactions',`start=2025-06-01&end=2025-06-30&type=${t}`]),['currency:reconciliation','currencies/PHP/transactions','start=2025-06-01&end=2025-06-30&type=reconciliation'],...[ctx.native,ctx.twin].flatMap(a=>['all','reconciliation','special'].map(t=>[`asset:${a.id}:${t}`,`accounts/${a.id}/transactions`,`start=2025-06-01&end=2025-08-01&type=${t}`]))];
    for(const [label,path,query] of routes){const groups=sort((await list(path,query)).map(groupView));for(const g of groups){if(union.has(g.id))assert.deepEqual(union.get(g.id),g,'Conflicting group projection');union.set(g.id,g);}surfaces.push({label,groups:groups.map(g=>({id:g.id,hash:hash(g)}))});}
    for(const g of ctx.groups)assert.deepEqual(union.get(g.id),g,'Missing or changed fixture group');
    const groups=sort([...union.values()]).map(g=>({id:g.id,hash:hash(g),journals:g.transactions.map(t=>t.transaction_journal_id)}));
    assert.equal(new Set(groups.flatMap(g=>g.journals)).size,groups.reduce((n,g)=>n+g.journals.length,0),'Duplicate journals');
    let candidate=null;
    if(before){const added=groups.filter(g=>!before.groups.some(x=>x.id===g.id));if(added.length===1){const r=await detail(`transactions/${added[0].id}`,added[0].id),view=groupView(r);assert.deepEqual(union.get(r.id),view);if(view.transactions.length===1){const j=view.transactions[0].transaction_journal_id;const jr=await detail(`transaction-journals/${j}`,r.id);const partyRow=await detail(`accounts/${view.transactions[0][counterpartKey(ctx)]}`,view.transactions[0][counterpartKey(ctx)]);candidate={view,attributes:r.attributes,party:{id:partyRow.id,...pick(partyRow.attributes,['name','type','currency_code','active'])},journalMatches:equal(groupView(jr),view),links:(await list(`transaction-journals/${j}/links`)).length,goalEvents:(await list(`transactions/${r.id}/piggy-bank-events`)).length};}}}
    const result={details,associations,balances,accounts:sort([...accountUnion.values()]),primary,groups,surfaces,candidate};emit(label,result);return result;
  }
  try{
    await guard();const before=await snapshot('REST BEFORE');
    for(const b of before.balances){const expected=b.day==='2025-06-01'?0n:10000n;assert.equal(cents(b.amount),expected,'Unexpected fixture dated balance');}
    await guard();checkpoint='claim';const body=correctionPayload(ctx);await claim();claimed=true;attempts=1;emit('REST REQUEST',body);
    try{const r=await send('transactions','POST',body);status=r.status;responseId=r.data?.data?.id??null;if(typeof responseId!=='string'||!idPattern.test(responseId))responseId=null;emit('REST RESPONSE',{status,responseId,validationKeys:errors(r)});}catch{emit('REST RESPONSE',{status:null,transportError:true});}
    // Independent read-back even for HTTP rejection or lost response; never retry.
    await guard();const after=await snapshot('REST AFTER',before);comparison=compareSnapshots(before,after,ctx,status,responseId);emit('REST COMPARISON',comparison);await guard();
    return {incomplete:comparison.disposition==='uncertain-or-mismatch'?1:0,attempts,status,comparison};
  }catch{emit('REST INCOMPLETE',{checkpoint,attempts,status});return {incomplete:1,attempts,status,comparison};}
}
