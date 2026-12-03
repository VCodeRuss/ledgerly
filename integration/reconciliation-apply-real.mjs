// M3.2e: isolated synthetic fixture; only the dedicated app route may set a flag.
import assert from 'node:assert/strict';
import {open, writeFile, readFile, mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {money, check} from './seed.mjs';
import {collectProbeList} from './transaction-links-contract.mjs';
import {groupView, assertFreshResource} from './reconciliation-contract.mjs';
import {assertSplitGeometry, fullSplit, flagExpected, requireProjection} from './reconciliation-native-split.mjs';
import {snapshotHash} from './reconciliation-preview-real.mjs';

export const liveApproval='M3.2-DISPOSABLE-ONLY';
export const liveEmail='parity-b72db7be9a051345@example.com';
const range={start:'2025-06-01',end:'2025-06-30'};
const days=['2025-05-31','2025-06-14','2025-06-30','2025-07-01'];
const sorted=rows=>[...rows].sort((a,b)=>a.id.localeCompare(b.id));
const id=v=>typeof v==='string'&&/^[1-9]\d*$/.test(v);
export function requireLiveApproval(env,email){assert.equal(env.LEDGERLY_M32_APPROVAL,liveApproval,'Explicit disposable-only approval required');assert.equal(email,liveEmail,'Original synthetic user required');}
export async function reserveAttempt(directory,run){
  assert.match(run,/^[a-f0-9]{12}$/);
  const file=join(directory,'M3.2-live-attempt.json');
  const handle=await open(file,'wx',0o600);
  try{await handle.writeFile(JSON.stringify({run,kind:'M3.2 disposable apply; never retry automatically'})+'\n');await handle.sync();}finally{await handle.close();}
  return file;
}
async function list(api,path,query=''){
  const alias=path==='transactions'||path.endsWith('/transactions')?'transactions':path;
  let summary;
  const result=await collectProbeList(async p=>({status:200,data:await api(p.startsWith(alias+'?')?path+'?'+(query?query+'&':'')+p.slice(alias.length+1):p)}),alias,v=>{if(Object.hasOwn(v,'countBasis'))summary=v;});
  assert.ok(result.rows&&['rows','journals'].includes(summary?.countBasis),'Incomplete live verification list');return result.rows;
}
async function detail(api,path,expected){const row=(await api(path))?.data;assert.equal(row?.id,expected,'Read identity mismatch');return row;}
const accountView=r=>({id:r.id,name:r.attributes.name,type:r.attributes.type,active:r.attributes.active,currency:r.attributes.currency_code});
export async function inventory(api){return {accounts:sorted((await list(api,'accounts')).map(accountView)),groups:sorted((await list(api,'transactions','type=all')).map(groupView))};}
export function checkSetup(original,after,scope){
  assert.deepEqual(after.accounts.filter(a=>![scope.source,scope.account].includes(a.id)),original.accounts,'Prior account inventory changed');
  assert.deepEqual(after.groups.filter(g=>g.id!==scope.group),original.groups,'Prior transactions changed during fixture creation');
  assert.equal(after.accounts.length,original.accounts.length+2);assert.equal(after.groups.length,original.groups.length+1);
}
export async function createApplyFixture({api,raw,guard,run,original,report}){
  assert.match(run,/^[a-f0-9]{12}$/);const prefix=`Parity M32 ${run} `;
  const accounts=new Set(original.accounts.map(a=>a.id)),groups=new Set(original.groups.map(g=>g.id)),journals=new Set(original.groups.flatMap(g=>g.transactions.map(j=>j.transaction_journal_id)));
  const user=String((await api('about/user')).data.id);assert.ok(id(user));
  assert.equal((await list(api,'currencies')).filter(r=>r.attributes.code==='PHP'&&r.attributes.enabled===true&&r.attributes.decimal_places===2).length,1);
  async function create(path,body,known){await guard();const response=await raw(path,'POST',body);report.setup.push({path,status:response.status});assert.ok(response.status>=200&&response.status<300,'Fixture creation stopped; do not retry');const key=assertFreshResource(response.data?.data,known);return detail(api,`${path}/${key}`,key);}
  async function asset(suffix){const name=prefix+suffix;const r=await create('accounts',{name,type:'asset',active:true,account_role:'defaultAsset',currency_code:'PHP',virtual_balance:'0.00',include_net_worth:false},accounts);assert.equal(r.attributes.name,name);assert.equal(r.attributes.type,'asset');assert.equal(r.attributes.currency_code,'PHP');assert.equal(r.attributes.active,true);assert.equal(r.attributes.include_net_worth,false);money(r.attributes.virtual_balance,'0','virtual balance');return r.id;}
  const source=await asset('source'),account=await asset('statement');const title=prefix+'split';
  const transactions=['60.00','40.00'].map((amount,order)=>({type:'transfer',date:'2025-06-15T12:00:00+08:00',amount,currency_code:'PHP',description:`${title} journal ${order+1}`,source_id:source,destination_id:account,reconciled:false,order,notes:`${title} notes ${order+1}`}));
  assertSplitGeometry(transactions);
  const row=await create('transactions',{group_title:title,apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,transactions},groups);
  assert.equal(row.attributes.group_title,title);assert.equal(row.attributes.user,user);const splits=row.attributes.transactions;assertSplitGeometry(splits);
  for(const [i,s] of splits.entries()){assert.ok(id(s.transaction_journal_id)&&!journals.has(s.transaction_journal_id));journals.add(s.transaction_journal_id);for(const k of ['type','date','currency_code','description','source_id','destination_id','reconciled','notes','order'])assert.equal(s[k],transactions[i][k]);money(s.amount,transactions[i].amount,'Fixture amount');}
  return {run,prefix,user,source,account,group:row.id,journal:splits[0].transaction_journal_id,sibling:splits[1].transaction_journal_id};
}
export function applyEnvironment(scope,directory){return {FIREFLY_URL:'http://localhost:18080',LEDGERLY_RECONCILIATION_DISPOSABLE:'1',LEDGERLY_RECONCILIATION_ACCOUNT:scope.account,LEDGERLY_RECONCILIATION_GROUP:scope.group,LEDGERLY_RECONCILIATION_JOURNAL:scope.journal,LEDGERLY_RECONCILIATION_USER:scope.user,LEDGERLY_RECONCILIATION_FIXTURE_PREFIX:scope.prefix,LEDGERLY_RECONCILIATION_JOURNAL_DIR:directory};}
// Account-scoped special filters on the pinned engine can return ordinary
// transfers. Validate actual journal types and authoritative membership, not
// the filter label. Keep every returned projection in the before/after report.
export function validateApplySurface(path,required,views,full,scope){
  const matches=views.filter(v=>v.id===scope.group);
  assert.ok(matches.length<=1,'Duplicate fixture group in surface');
  const found=matches[0],scoped=path.startsWith('accounts/');
  if(required)assert.ok(found,'Target missing from complete statement');
  if(found){
    // The observed exception is account-scoped only. Keep global special
    // assertions strict until separately verified.
    assert.ok(required||scoped,'Ordinary transfer unexpectedly in global special list');
    assert.ok(found.transactions.every(j=>j.type==='transfer'),'Unexpected journal type in fixture projection');
    requireProjection(found,full,[scope.journal,scope.sibling]);
  }
  if(scoped)assert.equal(views.length,found?1:0,'Unexpected fixture account activity');
}
export async function applySnapshot(api,scope){
  const target=await detail(api,`transactions/${scope.group}`,scope.group),full=groupView(target);
  assert.equal(full.group_title,scope.prefix+'split');assertSplitGeometry(target.attributes.transactions);
  assert.deepEqual(target.attributes.transactions.map(s=>s.transaction_journal_id),[scope.journal,scope.sibling]);
  const global=await inventory(api),surfaces=[],balances=[],associations=[];
  const query=`start=${range.start}&end=${range.end}`;
  for(const [path,q,required] of [['transactions',query+'&type=all',true],['transactions',query+'&type=reconciliation',false],['transactions',query+'&type=special',false],['currencies/PHP/transactions',query+'&type=reconciliation',false],...[scope.source,scope.account].flatMap(a=>['all','reconciliation','special'].map(type=>[`accounts/${a}/transactions`,query+'&type='+type,type==='all']))]){
    const views=sorted((await list(api,path,q)).map(groupView));
    validateApplySurface(path,required,views,full,scope);
    surfaces.push({path,query:q,groups:views});
  }
  const journalDetails=[];
  for(const j of [scope.journal,scope.sibling]){const r=groupView(await detail(api,`transaction-journals/${j}`,scope.group));requireProjection(r,full,[j]);journalDetails.push({journal:j,view:r});const links=await list(api,`transaction-journals/${j}/links`);assert.equal(links.length,0);associations.push({journal:j,links:[]});}
  assert.equal((await list(api,`transactions/${scope.group}/piggy-bank-events`)).length,0);associations.push({group:scope.group,goalEvents:[]});
  for(const a of [scope.source,scope.account])for(const day of days){const r=await detail(api,`accounts/${a}?date=${day}`,a);assert.equal(r.attributes.currency_code,'PHP');assert.equal(r.attributes.current_balance_date.slice(0,10),day);money(r.attributes.current_balance,day<'2025-06-15'?'0':a===scope.source?'-100':'100','Dated balance');balances.push({id:a,day,amount:r.attributes.current_balance});}
  return {target:fullSplit(target,true),updatedAt:target.attributes.updated_at,global,surfaces,journalDetails,associations,balances};
}
export function verifyApplied(before,after,scope){
  const expected=structuredClone(before);const selected=expected.target.attributes.transactions.find(s=>s.transaction_journal_id===scope.journal);assert.equal(selected.reconciled,false);assert.equal(expected.target.attributes.transactions.find(s=>s.transaction_journal_id===scope.sibling).reconciled,false);
  expected.target=flagExpected(expected.target,scope.journal);expected.updatedAt=after.updatedAt;
  assert.ok(typeof after.updatedAt==='string'&&Number.isFinite(Date.parse(after.updatedAt)),'Invalid target timestamp');
  expected.global.groups=expected.global.groups.map(g=>g.id===scope.group?flagExpected(g,scope.journal):g);
  for(const s of expected.surfaces)s.groups=s.groups.map(g=>g.id===scope.group?flagExpected(g,scope.journal):g);
  expected.journalDetails=expected.journalDetails.map(j=>({...j,view:flagExpected(j.view,scope.journal)}));
  assert.deepEqual(after,expected,'Unexpected state change beyond selected flag');
}
export async function beginApplyRun({api,raw,guard,readGuard=guard,email,run,directory}){
  requireLiveApproval(process.env,email);await guard();await check(api);
  const original=await inventory(api);
  await reserveAttempt(directory,run);
  const journalDir=join(directory,`M3.2-operation-${run}`);await mkdir(journalDir);
  const report={kind:'M3.2e disposable guarded browser apply',run,version:'6.7.8',originalHash:snapshotHash(original),setup:[],checkpoint:'reserved',scope:null,before:null,after:null,browserPassed:false,reservationVerified:false,originalFixturePreserved:false,passed:false};
  const reportPath=join(directory,`M3.2-real-apply-${run}.json`);
  const save=()=>writeFile(reportPath,JSON.stringify(report,null,2)+'\n',{mode:0o600});
  try{await save();report.checkpoint='fixture-creation';report.scope=await createApplyFixture({api,raw,guard,run,original,report});report.checkpoint='before-snapshot';await guard();report.before=await applySnapshot(api,report.scope);checkSetup(original,report.before.global,report.scope);report.checkpoint='ready-for-browser';await save();}
  catch{try{await readGuard();await check(api);report.originalFixturePreserved=true;}catch{}await save();console.log(`Sanitized evidence: ${reportPath}`);throw Error('M3.2 fixture/preflight stopped. Preserve attempt and report; do not retry.');}
  return applySession({api,readGuard,journalDir,report,reportPath,save});
}

export function applySession({api,readGuard,journalDir,report,reportPath,save,verifyRetained=async()=>{},describeFailure=()=>({kind:'verification-failure'})}){
  return {scope:report.scope,journalDir,report,reportPath,async finish(browserPassed){
    report.browserPassed=browserPassed;report.checkpoint='final-identity-and-fixture';
    try{
      await readGuard();await check(api);report.originalFixturePreserved=true;
      report.checkpoint='after-snapshot';report.after=await applySnapshot(api,report.scope);
      report.checkpoint='compare-selected-flag-only';verifyApplied(report.before,report.after,report.scope);
      report.checkpoint='operation-reservation';
      const saved=JSON.parse(await readFile(join(journalDir,`flag-${report.scope.group}.json`),'utf8'));
      const c=saved.record?.candidate;assert.equal(c?.groupId,report.scope.group);assert.equal(c?.journalId,report.scope.journal);
      assert.deepEqual(c.body.transactions.map(j=>[j.transaction_journal_id,j.reconciled]),[[report.scope.journal,true],[report.scope.sibling,false]]);
      report.reservationVerified=true;
      report.checkpoint='retained-evidence';await verifyRetained();
      report.passed=browserPassed;report.checkpoint=browserPassed?'passed':'browser-failed';
    }catch(e){report.passed=false;report.failure=describeFailure(e);}
    finally{try{await verifyRetained();}catch(e){report.passed=false;report.retainedEvidenceFailure=describeFailure(e);if(report.checkpoint==='passed')report.checkpoint='retained-evidence';}await save();console.log(`Sanitized evidence: ${reportPath}`);}
    assert.ok(report.passed,'M3.2 live verification incomplete. Preserve evidence; no retry.');
  }};
}
