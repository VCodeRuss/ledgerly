// Disposable GET-only probe of the actual TypeScript adapter. No route or write transport.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { BASE, check, money } from './seed.mjs';
import { previewCases, previewSnapshot, range, snapshotHash } from './reconciliation-preview-real.mjs';

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const reportName = 'M3.5c-live-reader-balance-date.json';
const cases = [...previewCases, {id:'414', name:'Parity M32 a2294abd0fe6 statement', currency:'PHP', group:'314', source:'413', balance:'100', journals:[['334','60',false,'transfer','Parity M32 a2294abd0fe6 split journal 1'],['335','40',false,'transfer','Parity M32 a2294abd0fe6 split journal 2']]}];
const kind = v => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
const fieldNames = ['version','total_pages','current_page','total','count','per_page','id','type','user','user_group','in_use','can_see_members','members','you','user_id','roles','current_balance','current_balance_date','currency_code','updated_at','group_title','transactions','reconciled','source_balance_after','destination_balance_after','source_balance_dirty','destination_balance_dirty'];
function shape(value) {
  if (!value || typeof value !== 'object') return {kind:kind(value)};
  return Object.fromEntries(fieldNames.filter(k=>Object.hasOwn(value,k)).map(k=>[k,kind(value[k])]));
}
function summary(value) {
  const d=value?.data, a=d?.attributes;
  return {dataKind:kind(d), dataShape:shape(d), attributesShape:shape(a), memberShapes:Array.isArray(a?.members)?a.members.slice(0,5).map(shape):[], listCount:Array.isArray(d)?d.length:undefined, paginationShape:shape(value?.meta?.pagination)};
}
// Only bounded counts and boolean contract checks, never raw membership values.
function administrationSummary(value, userId) {
  const data=value?.data, a=data?.attributes;
  const members=Array.isArray(a?.members)?a.members:null;
  const own=members?.filter(m=>m?.you===true)??[];
  const matching=own.filter(m=>userId!==undefined&&m.user_id===userId);
  const roles=matching.length===1&&Array.isArray(matching[0].roles)?matching[0].roles:null;
  return {typeMatches:data?.type==='user_groups',idMatches:data?.id==='1',active:typeof a?.in_use==='boolean'?a.in_use:null,canSeeMembers:typeof a?.can_see_members==='boolean'?a.can_see_members:null,memberCount:members?.length??null,markedSelfCount:own.length,matchingSelfCount:matching.length,identityObserved:userId!==undefined,rolesAreStrings:roles===null?null:roles.every(r=>typeof r==='string'),hasTransactionRole:roles===null?null:roles.some(r=>['owner','full','mng_trx'].includes(r))};
}
// No raw values or remote messages enter the report. Compare repeated responses in memory.
function changed(a,b) {
  if (snapshotHash(a)===snapshotHash(b)) return [];
  const x=a?.data?.attributes, y=b?.data?.attributes;
  if (!x || !y) return ['response'];
  const keys=fieldNames.filter(k=>snapshotHash(x[k]??null)!==snapshotHash(y[k]??null));
  if (Object.keys(x).some(k=>!fieldNames.includes(k)&&snapshotHash(x[k]??null)!==snapshotHash(y[k]??null)) || Object.keys(y).some(k=>!Object.hasOwn(x,k))) keys.push('other-attributes');
  return keys.length?keys:['response'];
}
export function guardedReaderTransport(c, token, trace, transport=fetch) {
  const allowed=new Set(['/api/v1/about','/api/v1/about/user','/api/v1/user-groups/1','/api/v1/user-groups',`/api/v1/accounts/${c.id}`,`/api/v1/accounts/${c.source}`,`/api/v1/accounts/${c.id}/transactions`,`/api/v1/transactions/${c.group}`,`/api/v1/transactions/${c.group}/piggy-bank-events`,...c.journals.map(j=>`/api/v1/transaction-journals/${j[0]}/links`)]);
  const previous=new Map();let observedBytes=0, observedUserId;
  return async (input, init) => {
    const url=new URL(input);
    if(url.origin!==BASE || url.username || url.password || url.hash || !allowed.has(url.pathname) || init?.method!=='GET' || init.body!=null || init.redirect!=='manual' || new Headers(init.headers).get('authorization')!==`Bearer ${token}`) throw Error('Probe transport refused request');
    for(const [k,v] of url.searchParams) if(!['page','limit','start','end','type','date'].includes(k)||!/^([0-9]+|all|2025-0[56]-[0-9]{2})$/.test(v)) throw Error('Probe query refused');
    const key=url.pathname+url.search;
    const item={path:key,status:null};trace.push(item);
    const response=await transport(url,init);item.status=response.status;
    if(!response.ok||!response.body) return response;
    const reader=response.body.getReader(), chunks=[];let size=0;
    while(true){const p=await reader.read();if(p.done)break;size+=p.value.length;if(size>2*1024*1024){await reader.cancel();throw Error('Probe response too large');}chunks.push(p.value);}
    observedBytes+=size;if(observedBytes>32*1024*1024)throw Error('Probe aggregate response limit');
    const bytes=Buffer.concat(chunks);
    try{const parsed=JSON.parse(bytes.toString('utf8'));item.shape=summary(parsed);if(url.pathname==='/api/v1/about/user'){const id=parsed?.data?.id;observedUserId=typeof id==='string'?id:typeof id==='number'&&Number.isSafeInteger(id)?String(id):undefined;}if(url.pathname==='/api/v1/user-groups/1')item.administration=administrationSummary(parsed,observedUserId);if(url.pathname==='/api/v1/user-groups'&&Array.isArray(parsed.data)){const rows=parsed.data.filter(r=>r?.id==='1');item.administrationMatches=rows.length;item.activeCount=parsed.data.filter(r=>r?.attributes?.in_use===true).length;if(rows.length===1)item.administration=administrationSummary({data:rows[0]},observedUserId);}if(previous.has(key))item.changedFields=changed(previous.get(key),parsed);previous.set(key,parsed);}catch{item.invalidJson=true;}
    return new Response(bytes,{status:response.status,statusText:response.statusText,headers:response.headers});
  };
}
async function fixtureSnapshot(api) {
  const prior=await previewSnapshot(api), c=cases.at(-1);
  const group=(await api(`transactions/${c.group}`)).data;
  assert.equal(group.id,c.group);assert.equal(group.attributes.group_title,'Parity M32 a2294abd0fe6 split');assert.equal(group.attributes.user,'1');
  assert.equal(group.attributes.transactions.length,c.journals.length);
  for(const [id,amount,flag,type,description] of c.journals){const j=group.attributes.transactions.find(s=>s.transaction_journal_id===id);assert.ok(j);assert.equal(j.reconciled,flag);assert.equal(j.type,type);assert.equal(j.description,description);assert.equal(j.source_id,c.source);assert.equal(j.destination_id,c.id);assert.equal(j.currency_code,c.currency);money(j.amount,amount,'Pinned undo fixture');}
  const dated=[];
  for(const [id,balance] of [[c.source,'-100'],[c.id,'100']])for(const [day,amount] of [['2025-05-31','0'],[range.end,balance]]){const row=(await api(`accounts/${id}?date=${day}`)).data;assert.equal(row.id,id);assert.equal(row.attributes.current_balance_date.slice(0,10),day);money(row.attributes.current_balance,amount,'Pinned undo fixture balance');dated.push({id,day,amount:row.attributes.current_balance});}
  return {prior,group,dated};
}
export async function runBatchReadProbe({api,token,guard,directory}) {
  const report={kind:'M3.5c disposable live reader',version:'6.7.8',method:'GET-only',cases:[],fixturePreserved:false,passed:false};
  const savedBase=process.env.FIREFLY_URL;
  let temp, before;
  try {
    await guard();await check(api);before=await fixtureSnapshot(api);
    temp=await mkdtemp(join(tmpdir(),'ledgerly-batch-read-'));
    const compile=spawnSync(process.execPath,[require.resolve('typescript/bin/tsc'),'--target','ES2022','--module','commonjs','--moduleResolution','node','--strict','--skipLibCheck','--esModuleInterop','--types','node','--rootDir',root,'--outDir',temp,join(root,'lib/firefly/reconciliation-batch-reader.ts')],{cwd:root,encoding:'utf8',stdio:'pipe',timeout:120000});
    if(compile.status!==0){report.checkpoint='compile-failed';throw Error('Probe compile failed');}
    await writeFile(join(temp,'package.json'),'{"type":"commonjs"}',{flag:'wx'});
    const {createBatchReader}=require(join(temp,'lib/firefly/reconciliation-batch-reader.js'));
    const {planExpandedStatement}=require(join(temp,'lib/firefly/reconciliation-expanded-plan.js'));
    process.env.FIREFLY_URL=BASE;
    const secret=randomBytes(32).toString('hex');
    const today=new Date(Date.now()-86400000).toISOString().slice(0,10);
    for(const c of cases){
      const result={account:c.id,group:c.group,currency:c.currency,reader:'blocked',planner:'not-run',trace:[]};report.cases.push(result);
      await guard();
      try{
        const reader=createBatchReader({base:BASE,token},secret,guardedReaderTransport(c,token,result.trace));
        const selectedJournalIds=c.journals.filter(j=>!j[2]).map(j=>j[0]);
        const request={accountId:c.id,range,today,statementEndingBalance:c.balance,selectedJournalIds};
        const {snapshot}=await reader.collect(request);
        assert.equal(snapshot.accountId,c.id);assert.equal(snapshot.groups.length,1);assert.equal(snapshot.groups[0].id,c.group);assert.equal(snapshot.userId,'1');assert.equal(snapshot.userGroupId,'1');
        const rows=snapshot.groups[0].attributes.transactions;
        assert.deepEqual(rows.map(j=>[j.transaction_journal_id,j.reconciled]),c.journals.map(j=>[j[0],j[2]]));
        money(snapshot.opening.amount,'0','Opening balance');money(snapshot.closing.amount,c.balance,'Closing balance');
        result.reader='passed';
        if(selectedJournalIds.length){const plan=planExpandedStatement(snapshot,snapshot,request);result.planner=plan.status; if(plan.status==='blocked')result.plannerReason=plan.reason;}
        else result.planner='not-applicable-already-cleared';
      }catch{result.reader='blocked';}
      console.log(`Reader ${c.id} (${c.currency}): ${result.reader}; planner: ${result.planner}`);
    }
    report.checkpoint='cases-complete';
  }catch{report.checkpoint??='preflight-or-guard-failed';}
  finally{
    if(savedBase===undefined)delete process.env.FIREFLY_URL;else process.env.FIREFLY_URL=savedBase;
    if(temp)await rm(temp,{recursive:true,force:true}).catch(()=>{report.cleanupFailed=true;});
    try{await guard();await check(api);const after=await fixtureSnapshot(api);report.fixturePreserved=Boolean(before)&&snapshotHash(before)===snapshotHash(after);}catch{report.fixturePreserved=false;}
    report.passed=report.checkpoint==='cases-complete'&&report.fixturePreserved&&!report.cleanupFailed&&report.cases.length===cases.length&&report.cases.every(c=>c.reader==='passed');
    // Preserve previous runs: use exclusive numbered reports; the first has the requested name.
    let path=join(directory,reportName);
    try{await writeFile(path,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});}catch(e){if(e.code!=='EEXIST')throw e;path=join(directory,`M3.5c-live-reader-balance-date-${randomBytes(5).toString('hex')}.json`);await writeFile(path,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});}
    console.log(`Evidence: ${path}`);
  }
  return report;
}
