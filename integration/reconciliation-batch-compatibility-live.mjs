// M3.5d.4b.2: exact approved compatibility fixture; CLI only.
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {lstat,readFile,mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {BASE,check,money} from './seed.mjs';
import {inventory,liveEmail} from './reconciliation-apply-real.mjs';
import {snapshotHash} from './reconciliation-preview-real.mjs';
import {exclusive,pinned,verifyFixture} from './reconciliation-batch-fixture.mjs';
import {scope as oldScope} from './reconciliation-batch-apply-undo.mjs';
import {matrix,accountBody,groupBody,requestFor,assessCase,readTransport,preservedHashes,verifyCreatedDetails} from './reconciliation-batch-compatibility.mjs';
const require=createRequire(import.meta.url),root=dirname(dirname(fileURLToPath(import.meta.url)));
const run='62c3a73be5c8',prefix=`Parity M35C ${run} `,stem='M3.5d-compatibility',out=`${stem}-apply-undo`;
const fixtureHash='c23c622c0aabb3378de2761f078b7b596f6716da6d5f4122fb1c3d068e466b7f';
const sha=b=>createHash('sha256').update(b).digest('hex');
const accountIds=['417','418','419','420','421','422','423','424'];
const approvedRows=
[
  {
    "key": "PHP-deposit-single",
    "groupId": "317",
    "journalIds": [
      "340"
    ],
    "accountId": "417",
    "initialFlags": [
      false
    ],
    "range": {
      "start": "2025-06-01",
      "end": "2025-06-03"
    },
    "opening": "0.00",
    "closing": "30.00",
    "statementEndingBalance": "30.00",
    "planDigest": "de660598e5694615218d675d9037f159b71de24d2ca68b3e46c318da8aa0a182"
  },
  {
    "key": "PHP-deposit-split",
    "groupId": "318",
    "journalIds": [
      "341",
      "342"
    ],
    "accountId": "417",
    "initialFlags": [
      false,
      true
    ],
    "range": {
      "start": "2025-06-04",
      "end": "2025-06-06"
    },
    "opening": "30.00",
    "closing": "130.00",
    "statementEndingBalance": "130.00",
    "planDigest": "fadbd147c6e667bfc9bd15e6353b392c58a4f3ad690db6ccef7c8ca58fc149b0"
  },
  {
    "key": "PHP-withdrawal-single",
    "groupId": "319",
    "journalIds": [
      "343"
    ],
    "accountId": "417",
    "initialFlags": [
      false
    ],
    "range": {
      "start": "2025-06-07",
      "end": "2025-06-09"
    },
    "opening": "130.00",
    "closing": "120.00",
    "statementEndingBalance": "120.00",
    "planDigest": "662e686bc1526fada89ab142b42effa38f026a94a40e6f3f0c5d8c50647f9d93"
  },
  {
    "key": "PHP-withdrawal-split",
    "groupId": "320",
    "journalIds": [
      "344",
      "345"
    ],
    "accountId": "417",
    "initialFlags": [
      false,
      false
    ],
    "range": {
      "start": "2025-06-10",
      "end": "2025-06-12"
    },
    "opening": "120.00",
    "closing": "95.00",
    "statementEndingBalance": "100.00",
    "planDigest": "0d80c99a3c5f1568301fbe06c8a6483677b291321aaa7d3cc21b91ed596f105c"
  },
  {
    "key": "PHP-transfer-single",
    "groupId": "321",
    "journalIds": [
      "346"
    ],
    "accountId": "417",
    "initialFlags": [
      false
    ],
    "range": {
      "start": "2025-06-13",
      "end": "2025-06-15"
    },
    "opening": "95.00",
    "closing": "110.00",
    "statementEndingBalance": "110.00",
    "planDigest": "108ab57e53615e7ab2e8b13b05968a864241c24d594e7c70f14f1fb3cbbeb481"
  },
  {
    "key": "PHP-transfer-split",
    "groupId": "322",
    "journalIds": [
      "347",
      "348"
    ],
    "accountId": "417",
    "initialFlags": [
      false,
      false
    ],
    "range": {
      "start": "2025-06-16",
      "end": "2025-06-18"
    },
    "opening": "110.00",
    "closing": "100.00",
    "statementEndingBalance": "102.00",
    "planDigest": "25b866968985cb504327ada161ef9893a1c41ab679f34bcfb6834115e3f1f0cf"
  },
  {
    "key": "USD-deposit-single",
    "groupId": "323",
    "journalIds": [
      "349"
    ],
    "accountId": "421",
    "initialFlags": [
      false
    ],
    "range": {
      "start": "2025-06-01",
      "end": "2025-06-03"
    },
    "opening": "0.00",
    "closing": "30.00",
    "statementEndingBalance": "30.00",
    "planDigest": "facbc46cf27e7cb13291fb98637d8d1217a0d3d1558d1bdb0430ab69eaf42b8d"
  },
  {
    "key": "USD-deposit-split",
    "groupId": "324",
    "journalIds": [
      "350",
      "351"
    ],
    "accountId": "421",
    "initialFlags": [
      false,
      true
    ],
    "range": {
      "start": "2025-06-04",
      "end": "2025-06-06"
    },
    "opening": "30.00",
    "closing": "130.00",
    "statementEndingBalance": "130.00",
    "planDigest": "4e4fc3bff10a194c4a9882967261679960a7df181f7136cfb9cfd5d71ff635c4"
  },
  {
    "key": "USD-withdrawal-single",
    "groupId": "325",
    "journalIds": [
      "352"
    ],
    "accountId": "421",
    "initialFlags": [
      false
    ],
    "range": {
      "start": "2025-06-07",
      "end": "2025-06-09"
    },
    "opening": "130.00",
    "closing": "120.00",
    "statementEndingBalance": "120.00",
    "planDigest": "2fe1120cbd3b39e4745a2ff0bc041107431ac9c3f841c4f6a664850b53dc22d2"
  },
  {
    "key": "USD-withdrawal-split",
    "groupId": "326",
    "journalIds": [
      "353",
      "354"
    ],
    "accountId": "421",
    "initialFlags": [
      false,
      false
    ],
    "range": {
      "start": "2025-06-10",
      "end": "2025-06-12"
    },
    "opening": "120.00",
    "closing": "95.00",
    "statementEndingBalance": "100.00",
    "planDigest": "56cd0333f059b71862915e3a7dbe4987db271892ccd1bee8134eb87ca3d92755"
  },
  {
    "key": "USD-transfer-single",
    "groupId": "327",
    "journalIds": [
      "355"
    ],
    "accountId": "421",
    "initialFlags": [
      false
    ],
    "range": {
      "start": "2025-06-13",
      "end": "2025-06-15"
    },
    "opening": "95.00",
    "closing": "110.00",
    "statementEndingBalance": "110.00",
    "planDigest": "20cbef1c987a4ccbd9155c2d101948e500d3755dc1193ad1244c479f4b8b8fd2"
  },
  {
    "key": "USD-transfer-split",
    "groupId": "328",
    "journalIds": [
      "356",
      "357"
    ],
    "accountId": "421",
    "initialFlags": [
      false,
      false
    ],
    "range": {
      "start": "2025-06-16",
      "end": "2025-06-18"
    },
    "opening": "110.00",
    "closing": "100.00",
    "statementEndingBalance": "102.00",
    "planDigest": "bbcd4994ed41a2d80d45d653701c918f3ee3c9493f3407396fffedf34c5e273b"
  }
];
export const approval='M3.5D-62c3a73be5c8-317-328-APPLY-UNDO';
export function requireCompatibilityLiveApproval(env,email){assert.equal(env.LEDGERLY_M35_COMPATIBILITY_LIVE_APPROVAL,approval,'Exact compatibility Apply/Undo approval required');assert.equal(email,liveEmail,'Original disposable identity required');assert.notEqual(env.DEMO,'1','Demo forbidden');}
async function bounded(path){const s=await lstat(path);assert.ok(s.isFile()&&!s.isSymbolicLink()&&s.size>0&&s.size<=16*1024*1024,'Invalid fixture evidence');const b=await readFile(path);assert.equal(b.length,s.size);return b;}
function accountsFor(i){const offset=i<6?0:4;return Object.fromEntries(['statement','peer','revenue','expense'].map((r,j)=>[r,accountIds[offset+j]]));}
export function verifyApprovedReport(report){assert.equal(report.run,run);assert.equal(report.version,'6.7.8');assert.equal(report.checkpoint,'fixture-reviewed');for(const k of ['passed','fixtureCreated','priorInventoryPreserved','priorEvidencePreserved','priorPinnedFixturesPreserved'])assert.equal(report[k],true);assert.deepEqual(report.accountIds,accountIds);assert.equal(report.cases.length,12);for(const [i,r] of report.cases.entries()){for(const [k,v] of Object.entries(approvedRows[i]))assert.deepEqual(r[k],v);assert.equal(r.reader,'passed');assert.equal(r.planner,'candidate');assert.equal(r.candidateForFutureReview,true);assert.equal(r.titlePreserved,true);assert.equal(r.reason,null);}}
export function verifyPrivate(priv,report){verifyApprovedReport(report);const {fixture,privateCases}=priv;assert.equal(fixture.prefix,prefix);assert.deepEqual(fixture.accountIds,accountIds);assert.equal(fixture.createdAccounts.length,8);assert.equal(fixture.cases.length,12);assert.equal(privateCases.length,12);for(const [i,a] of fixture.createdAccounts.entries()){assert.equal(a.id,accountIds[i]);assert.deepEqual(a.body,accountBody(prefix,i<4?'PHP':'USD',['statement','peer','revenue','expense'][i%4]));}for(const [i,p] of privateCases.entries()){const c=p.case,r=approvedRows[i],spec=matrix()[i],accounts=accountsFor(i);assert.deepEqual(c,fixture.cases[i]);assert.deepEqual(c.spec,spec);assert.equal(c.groupId,r.groupId);assert.deepEqual(c.journalIds,r.journalIds);assert.equal(c.accountId,r.accountId);assert.deepEqual(c.endpoints,[accounts[spec.source],accounts[spec.destination]].sort());const body=groupBody(prefix,spec,accounts);assert.equal(c.titlePreserved,true);assert.equal(c.actualTitle,body.group_title);assert.deepEqual(c.expectedTransactions,body.transactions);assert.deepEqual(p.request,requestFor(c));assert.equal(snapshotHash(p.plan),r.planDigest);assert.equal(assessCase(c,p.snapshot,p.plan).candidateForFutureReview,true);casePair(i,p.plan.groups[0]);}}
export function expectedInventory(before,index=null,applied=false){const next=structuredClone(before);assert.ok(index===null||Number.isInteger(index)&&index>=0&&index<12);for(const [i,r] of approvedRows.entries()){const groups=next.groups.filter(g=>g.id===r.groupId);assert.equal(groups.length,1);const g=groups[0];assert.deepEqual(g.transactions.map(j=>j.transaction_journal_id),r.journalIds);assert.deepEqual(g.transactions.map(j=>j.reconciled),r.initialFlags);if(i===index&&applied)g.transactions[0].reconciled=true;}return next;}
export function casePair(i,apply){const r=approvedRows[i];assert.ok(r);assert.equal(apply.status,'candidate');assert.equal(apply.groupId,r.groupId);assert.deepEqual(apply.journalIds,[r.journalIds[0]]);assert.equal(apply.body.group_title,prefix+r.key);assert.equal(apply.body.apply_rules,false);assert.equal(apply.body.fire_webhooks,false);assert.deepEqual(apply.body.transactions.map(j=>j.transaction_journal_id),r.journalIds);assert.deepEqual(apply.body.transactions.map(j=>j.reconciled),r.initialFlags.map((v,j)=>j===0||v));const spec=matrix()[i],expected=groupBody(prefix,spec,accountsFor(i));assert.deepEqual(Object.keys(apply).sort(),['body','groupId','journalIds','status']);assert.deepEqual(Object.keys(apply.body).sort(),['apply_rules','fire_webhooks','group_title','transactions']);for(const [j,t] of apply.body.transactions.entries()){assert.deepEqual(Object.keys(t).sort(),['amount','currency_id','date','description','destination_id','notes','order','reconciled','source_id','transaction_journal_id','type']);for(const k of ['type','date','description','order','source_id','destination_id'])assert.equal(t[k],expected.transactions[j][k]);money(t.amount,expected.transactions[j].amount,'Approved amount');assert.equal(t.notes,null);assert.match(t.currency_id,/^[1-9]\d{0,15}$/);}assert.equal(new Set(apply.body.transactions.map(t=>t.currency_id)).size,1);const undo=structuredClone(apply);undo.body.transactions[0].reconciled=false;return {apply:structuredClone(apply),undo};}
export function requireReview(review,i,direction){const r=approvedRows[i];assert.equal(review.direction,direction);assert.equal(review.accountId,r.accountId);assert.deepEqual(review.range,r.range);assert.equal(review.statementEndingBalance,r.statementEndingBalance);assert.equal(review.currency,r.key.slice(0,3));assert.equal(review.groups.length,1);const g=review.groups[0];assert.equal(g.groupId,r.groupId);assert.equal(g.title,prefix+r.key);assert.deepEqual(g.journalIds,[r.journalIds[0]]);assert.deepEqual(g.rows.map(j=>[j.journalId,j.selected,j.reconciled]),r.journalIds.map((id,j)=>[id,j===0,j===0?direction==='apply':r.initialFlags[j]]));}
// Single-use, fixture-specific transport. No route imports or ambient URL.
export function createCaseWriter({index,apply,token,guard,checkpoint,transport}){const pair=casePair(index,apply),ordered=[pair.apply,pair.undo];assert.ok(typeof token==='string'&&/^[\x21-\x7e]{1,3000}$/.test(token));assert.equal(typeof guard,'function');assert.equal(typeof transport,'function');let cursor=0,busy=false,halted=false;return async candidate=>{assert.ok(!busy&&!halted&&cursor<2,'Writer unavailable');busy=true;try{const expected=ordered[cursor];assert.equal(snapshotHash(candidate),snapshotHash(expected),'Unapproved candidate');await guard(cursor);const direction=cursor===0?'apply':'undo';const body=JSON.stringify(expected.body);assert.ok(Buffer.byteLength(body)<=16*1024);await checkpoint({group:expected.groupId,direction,status:'reserved'});cursor++;const response=await transport(`${BASE}/api/v1/transactions/${expected.groupId}`,{method:'PUT',redirect:'manual',cache:'no-store',headers:{Authorization:`Bearer ${token}`,Accept:'application/json','Content-Type':'application/json','X-Trace-Id':randomUUID()},body,signal:AbortSignal.timeout(15000)});await checkpoint({group:expected.groupId,direction,status:response.status});if(response.body)await response.body.cancel();assert.equal(response.status,200,'Write unverified');}catch{halted=true;throw Error('Compatibility write stopped; no retry');}finally{busy=false;}};}
export async function executeCase({engine,reopen,owner,preview,request,index,checkpoint,verify,result}){const a=await engine.reviewApply(owner,preview,request);requireReview(a,index,'apply');result.apply={operationId:a.operationId,status:'reviewed'};await checkpoint('apply-reviewed');const ar=await engine.confirm(owner,a.token);result.apply.status=ar.status;await checkpoint('apply-returned');assert.equal(ar.status,'complete');assert.equal(ar.operationId,a.operationId);result.apply.recovery=await engine.recover(owner,a.operationId);assert.equal(result.apply.recovery.completeAndCurrent,true);assert.deepEqual(result.apply.recovery.progress,{status:'complete',rows:[{groupId:approvedRows[index].groupId,status:'verified'}],remaining:[]});await verify(true);await checkpoint('apply-verified');const next=reopen();const u=await next.reviewUndo(owner,a.operationId);requireReview(u,index,'undo');assert.notEqual(u.operationId,a.operationId);result.undo={operationId:u.operationId,status:'reviewed'};await checkpoint('undo-reviewed');const ur=await next.confirm(owner,u.token);result.undo.status=ur.status;await checkpoint('undo-returned');assert.equal(ur.status,'complete');assert.equal(ur.operationId,u.operationId);result.undo.recovery=await next.recover(owner,u.operationId);assert.equal(result.undo.recovery.completeAndCurrent,true);assert.deepEqual(result.undo.recovery.progress,{status:'complete',rows:[{groupId:approvedRows[index].groupId,status:'verified'}],remaining:[]});await verify(false);await checkpoint('undo-verified');}
async function compile(){const temp=await mkdtemp(join(tmpdir(),'ledgerly-m35-matrix-'));try{const c=spawnSync(process.execPath,[require.resolve('typescript/bin/tsc'),'--target','ES2022','--module','commonjs','--moduleResolution','node','--strict','--skipLibCheck','--esModuleInterop','--types','node','--rootDir',root,'--outDir',temp,...['reader','execution'].map(n=>join(root,`lib/firefly/reconciliation-batch-${n}.ts`))],{cwd:root,encoding:'utf8',stdio:'pipe',timeout:120000});assert.equal(c.status,0,'Batch compile failed');await writeFile(join(temp,'package.json'),' {"type":"commonjs"}\n',{flag:'wx'});const modules={};for(const n of ['batch-reader','batch-execution','batch-store','batch-snapshot','expanded-plan'])Object.assign(modules,require(join(temp,`lib/firefly/reconciliation-${n}.js`)));return {modules,close:()=>rm(temp,{recursive:true,force:true})};}catch(e){await rm(temp,{recursive:true,force:true});throw e;}}
async function oldDetails(api){await verifyFixture(api,oldScope);const groups=[];for(const g of oldScope.groups){const r=(await api(`transactions/${g.id}`)).data;assert.equal(r.id,g.id);assert.deepEqual(r.attributes.transactions.map(j=>j.transaction_journal_id),g.journals);assert.ok(r.attributes.transactions.every(j=>j.reconciled===false));groups.push(r.attributes);}return {old:await pinned(api),groups};}
export async function runCompatibilityLive({api,guard,email,token,directory}){
  requireCompatibilityLiveApproval(process.env,email);await guard();await check(api);const reportPath=join(directory,`${stem}.json`),privatePath=join(directory,`${stem}-private-${run}.json`),markerPath=join(directory,`${stem}-attempt.json`);const rb=await bounded(reportPath),pb=await bounded(privatePath),mb=await bounded(markerPath);assert.equal(sha(rb),fixtureHash,'Fixture report hash mismatch');assert.equal(JSON.parse(mb).run,run);const priv=JSON.parse(pb);verifyPrivate(priv,JSON.parse(rb));assert.deepEqual(await preservedHashes(directory),priv.priorHashes);
  const report={kind:'M3.5d exact compatibility Apply and recorded Undo',version:'6.7.8',run,fixtureHash,checkpoint:'reserved',cases:[],writes:[],priorEvidencePreserved:false,inventoryPreserved:false,finalFlagsRestored:false,passed:false};const path=join(directory,`${out}.json`);await exclusive(join(directory,`${out}-attempt.json`),{run,approval,noRetry:true});await exclusive(path,report);const checkpoint=async stage=>{report.checkpoint=stage;await writeFile(path,JSON.stringify(report,null,2)+'\n',{mode:0o600});};const oldBase=process.env.FIREFLY_URL;let compiled;
  const preserve=async()=>{assert.deepEqual(await preservedHashes(directory),priv.priorHashes);for(const [p,b] of [[reportPath,rb],[privatePath,pb],[markerPath,mb]])assert.equal(sha(await bounded(p)),sha(b));};
  try{await checkpoint('compile');compiled=await compile();const m=compiled.modules;process.env.FIREFLY_URL=BASE;const before=await inventory(api),old=await oldDetails(api);expectedInventory(before);await verifyCreatedDetails(api,priv.fixture);const storeRoot=join(directory,`${out}-stores-${run}`);await mkdir(storeRoot,{mode:0o700});await exclusive(join(storeRoot,'inventory-before.json'),before);const secret=randomBytes(32).toString('hex');
    const finalSnapshots=[];const readers=priv.privateCases.map(p=>m.createBatchReader({base:BASE,token},secret,readTransport(p.case,token)));
    const fresh=async i=>{await guard();const p=priv.privateCases[i],initial=await readers[i].collect(p.request);assert.ok(m.sameBatchSnapshot(p.snapshot,initial.snapshot),'Fixture snapshot drift');assert.equal(snapshotHash(m.planExpandedStatement(p.snapshot,initial.snapshot,p.request)),approvedRows[i].planDigest,'Reviewed plan drift');return initial;};
    await checkpoint('preflight-all');for(let i=0;i<12;i++)await fresh(i);await preserve();assert.deepEqual(await inventory(api),before);await checkpoint('all-reviewed');
    for(const [i,p] of priv.privateCases.entries()){const row=approvedRows[i],result={key:row.key,groupId:row.groupId,selectedJournalId:row.journalIds[0],planDigest:row.planDigest,apply:null,undo:null,passed:false};report.cases.push(result);await checkpoint(`${row.key}:preflight`);const initial=await fresh(i),config={directory:join(storeRoot,row.groupId),storeId:randomUUID(),secret:randomBytes(32).toString('hex')};await mkdir(config.directory,{mode:0o700});await exclusive(join(config.directory,'private-config.json'),{config,readerSecret:secret,owner:initial.owner});await m.provisionBatchStore(config);
      const verify=async applied=>{await guard();await preserve();assert.deepEqual(await inventory(api),expectedInventory(before,i,applied),'Unexpected projected inventory change');assert.equal(snapshotHash(await oldDetails(api)),snapshotHash(old),'Earlier pinned fixture changed');};
      assert.equal(snapshotHash(p.plan),row.planDigest);const writer=createCaseWriter({index:i,apply:p.plan.groups[0],token,guard:async cursor=>{requireCompatibilityLiveApproval(process.env,email);await verify(cursor===1);await guard();},checkpoint:async w=>{if(w.status==='reserved')report.writes.push(w);else{assert.equal(report.writes.at(-1).group,w.group);report.writes.at(-1).status=w.status;}await checkpoint(`${row.key}:put-${w.status}`);},transport:fetch});
      const adapter={read:async(owner,req)=>{assert.equal(owner,initial.owner);assert.deepEqual(req,p.request);await guard();return readers[i].read(owner,req);},send:async(owner,candidate)=>{assert.equal(owner,initial.owner);return writer(candidate);}};const reopen=()=>m.createBatchExecution(config,adapter);await executeCase({engine:reopen(),reopen,owner:initial.owner,preview:p.snapshot,request:p.request,index:i,checkpoint:s=>checkpoint(`${row.key}:${s}`),verify,result});const recordedAfter=JSON.parse(await bounded(join(config.directory,`batch-${result.undo.operationId}-after-0.json`)));const restored=await readers[i].collect(p.request);assert.ok(m.sameBatchSnapshot(recordedAfter,restored.snapshot),'Restored snapshot differs from authenticated Undo readback');finalSnapshots.push(recordedAfter);result.passed=true;await checkpoint(`${row.key}:complete`);
    }
    await checkpoint('final-readback');for(const [i,p] of priv.privateCases.entries()){await guard();const current=await readers[i].collect(p.request);assert.ok(m.sameBatchSnapshot(finalSnapshots[i],current.snapshot),'Previously restored case changed');}assert.equal(report.writes.length,24);assert.ok(report.writes.every(w=>w.status===200));await guard();await preserve();assert.deepEqual(await inventory(api),before);await verifyCreatedDetails(api,priv.fixture);assert.equal(snapshotHash(await oldDetails(api)),snapshotHash(old));report.priorEvidencePreserved=true;report.inventoryPreserved=true;report.finalFlagsRestored=true;report.passed=true;await checkpoint('complete');
  }catch{report.passed=false;try{await preserve();report.priorEvidencePreserved=true;}catch{report.priorEvidencePreserved=false;}await checkpoint(`blocked-${report.checkpoint}`);}finally{if(oldBase===undefined)delete process.env.FIREFLY_URL;else process.env.FIREFLY_URL=oldBase;if(compiled)await compiled.close().catch(()=>{});}return report;
}

// Read-only diagnosis of the exact observed rejection, never a resume path.
const failedHash='063c82b02d1e076da40f2679e2aff9c455e0cd3a459d34bef33b01bc9264c1a9';
const stoppedOperation='0012ed8b-728e-4d04-ad65-6ea5ebaa0b30';
const restoredOperation='ad1330eb-b0e9-4ac8-ba67-8f75fc1471da';
export function verifyFailedReport(bytes){
  assert.equal(sha(bytes),failedHash,'Failed report hash mismatch');
  const r=JSON.parse(bytes);
  assert.equal(r.run,run);assert.equal(r.fixtureHash,fixtureHash);assert.equal(r.passed,false);
  assert.equal(r.checkpoint,'blocked-PHP-deposit-split:apply-returned');
  assert.deepEqual(r.writes,[{group:'317',direction:'apply',status:200},{group:'317',direction:'undo',status:200},{group:'318',direction:'apply',status:422}]);
  assert.equal(r.cases.length,2);assert.equal(r.cases[0].undo.operationId,restoredOperation);assert.equal(r.cases[1].apply.operationId,stoppedOperation);assert.equal(r.cases[1].undo,null);
  return r;
}
export function diagnosticAdapter(reader,owner,request,guard){return {
  read:async(o,r)=>{assert.equal(o,owner);assert.deepEqual(r,request);await guard();return reader.read(o,r);},
  send:async()=>{throw Error('Read-only diagnostic: send forbidden');}
};}
export function diagnosticCase(row,snapshot,reference,matches){
  assert.equal(snapshot.complete,true);assert.equal(snapshot.accountId,row.accountId);assert.equal(snapshot.userId,'1');assert.equal(snapshot.userGroupId,'1');
  assert.deepEqual(snapshot.groups.map(g=>g.id),[row.groupId]);
  const journals=snapshot.groups[0].attributes.transactions;
  assert.deepEqual(journals.map(j=>j.transaction_journal_id),row.journalIds);
  assert.ok(journals.every(j=>typeof j.reconciled==='boolean'));
  const flags=journals.map(j=>j.reconciled);
  return {key:row.key,groupId:row.groupId,flags,initialFlagsMatch:JSON.stringify(flags)===JSON.stringify(row.initialFlags),snapshotMatches:matches(reference,snapshot),openingMatches:snapshot.opening.amount===reference.opening.amount,closingMatches:snapshot.closing.amount===reference.closing.amount};
}
async function diagnosticTree(directory,maxFiles=128){
  const {readdir}=await import('node:fs/promises');const hashes={};
  async function walk(rel){const p=join(directory,rel),s=await lstat(p);assert.ok(!s.isSymbolicLink());if(s.isDirectory()){for(const name of (await readdir(p)).sort())await walk(rel?`${rel}/${name}`:name);}else{assert.ok(Object.keys(hashes).length<maxFiles);hashes[rel]=s.size===0&&s.isFile()?sha(await readFile(p)):sha(await bounded(p));}}
  await walk('');return hashes;
}
export async function diagnoseCompatibilityFailure({api,guard,email,token,directory}){
  assert.equal(email,liveEmail);assert.notEqual(process.env.DEMO,'1');await guard();
  const failedPath=join(directory,`${out}.json`),fixturePath=join(directory,`${stem}.json`),privatePath=join(directory,`${stem}-private-${run}.json`),markerPath=join(directory,`${out}-attempt.json`),storeRoot=join(directory,`${out}-stores-${run}`);
  const evidencePaths=[failedPath,fixturePath,privatePath,markerPath,join(directory,`${stem}-attempt.json`)];
  const evidence=await Promise.all(evidencePaths.map(bounded));verifyFailedReport(evidence[0]);assert.equal(sha(evidence[1]),fixtureHash);assert.deepEqual(JSON.parse(evidence[3]),{run,approval,noRetry:true});assert.equal(JSON.parse(evidence[4]).run,run);
  const priv=JSON.parse(evidence[2]);verifyPrivate(priv,JSON.parse(evidence[1]));assert.deepEqual(await preservedHashes(directory),priv.priorHashes);
  const retained=await diagnosticTree(storeRoot);
  const report={kind:'M3.5d read-only rejected compatibility diagnosis',version:'6.7.8',run,method:'GET-only',failedReportHash:failedHash,checkpoint:'reserved',cases:[],failedRecovery:null,restoredRecovery:null,inventoryMatches:false,evidencePreserved:false,passed:false};
  const path=join(directory,`${stem}-failure-diagnostic.json`);await exclusive(path,report);
  const checkpoint=async stage=>{report.checkpoint=stage;await writeFile(path,JSON.stringify(report,null,2)+'\n',{mode:0o600});};
  const oldBase=process.env.FIREFLY_URL;let compiled;
  const preserve=async()=>{assert.deepEqual(await diagnosticTree(storeRoot),retained);assert.deepEqual(await preservedHashes(directory),priv.priorHashes);for(const [i,p] of evidencePaths.entries())assert.equal(sha(await bounded(p)),sha(evidence[i]));};
  try{
    await checkpoint('compile');compiled=await compile();const m=compiled.modules;process.env.FIREFLY_URL=BASE;
    const configs=await Promise.all(['317','318'].map(async group=>JSON.parse(await bounded(join(storeRoot,group,'private-config.json')))));
    for(const [i,c] of configs.entries()){assert.equal(c.config.directory,join(storeRoot,String(317+i)));assert.match(c.readerSecret,/^[a-f0-9]{64}$/);assert.match(c.owner,/^[a-f0-9]{64}$/);}
    assert.equal(configs[0].readerSecret,configs[1].readerSecret);
    const readers=priv.privateCases.map(p=>m.createBatchReader({base:BASE,token},configs[0].readerSecret,readTransport(p.case,token)));
    for(const [i,p] of priv.privateCases.entries()){
      await checkpoint(`read-${approvedRows[i].groupId}`);await guard();
      const fresh=await readers[i].collect(p.request);assert.equal(fresh.owner,configs[0].owner);
      let reference=p.snapshot;
      if(i<2){const c=configs[i],op=i===0?restoredOperation:stoppedOperation;assert.equal(fresh.owner,c.owner);const engine=m.createBatchExecution(c.config,diagnosticAdapter(readers[i],c.owner,p.request,guard));const recovered=await engine.recover(c.owner,op);
        if(i===0){report.restoredRecovery=recovered;reference=JSON.parse(await bounded(join(c.config.directory,`batch-${op}-after-0.json`)));}else report.failedRecovery=recovered;
      }
      report.cases.push(diagnosticCase(approvedRows[i],fresh.snapshot,reference,m.sameBatchSnapshot));
    }
    await checkpoint('inventory');await guard();const before=JSON.parse(await bounded(join(storeRoot,'inventory-before.json')));expectedInventory(before);report.inventoryMatches=snapshotHash(await inventory(api))===snapshotHash(before);
    await preserve();report.evidencePreserved=true;
    report.passed=report.inventoryMatches&&report.cases.length===12&&report.cases.every(c=>c.initialFlagsMatch&&c.snapshotMatches&&c.openingMatches&&c.closingMatches)&&report.restoredRecovery?.completeAndCurrent===true&&report.failedRecovery?.lastReservedObservation==='unchanged'&&report.failedRecovery?.snapshotMatchesVerifiedPrefix===true;
    await checkpoint('complete');
  }catch{try{await preserve();report.evidencePreserved=true;}catch{report.evidencePreserved=false;}await checkpoint(`blocked-${report.checkpoint}`);}
  finally{if(oldBase===undefined)delete process.env.FIREFLY_URL;else process.env.FIREFLY_URL=oldBase;if(compiled)await compiled.close().catch(()=>{});}
  return report;
}

// New explicitly approved scope, never resumes the stopped attempt or repeats group 317.
export const remainingApproval='M3.5D-62c3a73be5c8-319-323-325-328-ONLY';
export const remainingIndices=Object.freeze([2,3,4,5,6,8,9,10,11]);
const diagnosticHash='c53e2b3ed241d8706382ff189963fbf4525794a5a46562878c965cf1b651bda1';
export function requireRemainingApproval(env,email){assert.equal(env.LEDGERLY_M35_REMAINING_APPROVAL,remainingApproval,'Exact remaining compatibility approval required');assert.equal(email,liveEmail);assert.notEqual(env.DEMO,'1');}
export function verifyRemainingDiagnostic(bytes){assert.equal(sha(bytes),diagnosticHash,'Diagnostic hash mismatch');const d=JSON.parse(bytes);assert.equal(d.run,run);assert.equal(d.failedReportHash,failedHash);assert.equal(d.checkpoint,'complete');assert.equal(d.method,'GET-only');assert.equal(d.passed,true);assert.equal(d.inventoryMatches,true);assert.equal(d.evidencePreserved,true);assert.equal(d.failedRecovery.lastReservedObservation,'unchanged');assert.equal(d.restoredRecovery.completeAndCurrent,true);assert.equal(d.cases.length,12);for(const [i,c] of d.cases.entries()){const r=approvedRows[i];assert.equal(c.groupId,r.groupId);assert.equal(c.key,r.key);assert.deepEqual(c.flags,r.initialFlags);for(const k of ['initialFlagsMatch','snapshotMatches','openingMatches','closingMatches'])assert.equal(c[k],true);}return d;}
// Capture only known validation keys, never messages, values, raw body or headers.
export async function validationFields(response){if(response.status!==422)return null;const result={fields:[],otherCount:0,available:false};const reader=response.body?.getReader();if(!reader)return result;try{const parts=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536)return result;parts.push(Buffer.from(value));}const parsed=JSON.parse(Buffer.concat(parts).toString('utf8'));const errors=parsed.errors;if(!errors||typeof errors!=='object'||Array.isArray(errors))return result;const keys=Object.keys(errors);const allowed=/^(?:group_title|transactions\.[01]\.(?:transaction_journal_id|type|date|order|amount|foreign_amount|currency_id|currency_code|foreign_currency_id|foreign_currency_code|description|source_id|source_name|destination_id|destination_name|reconciled|notes))$/;result.fields=keys.filter(k=>allowed.test(k)).sort();result.otherCount=keys.length-result.fields.length;result.available=true;return result;}catch{return result;}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}}
export function createRemainingWriter(args){assert.ok(remainingIndices.includes(args.index),'Case outside remaining approved scope');return createCaseWriter(args);}
export async function runRemainingCompatibility({api,guard,email,token,directory}){
  requireRemainingApproval(process.env,email);await guard();await check(api);
  const paths=[`${stem}.json`,`${stem}-private-${run}.json`,`${stem}-attempt.json`,`${out}.json`,`${out}-attempt.json`,`${stem}-failure-diagnostic.json`].map(n=>join(directory,n));const bytes=await Promise.all(paths.map(bounded));assert.equal(sha(bytes[0]),fixtureHash);assert.equal(JSON.parse(bytes[2]).run,run);verifyFailedReport(bytes[3]);assert.deepEqual(JSON.parse(bytes[4]),{run,approval,noRetry:true});verifyRemainingDiagnostic(bytes[5]);const priv=JSON.parse(bytes[1]);verifyPrivate(priv,JSON.parse(bytes[0]));assert.deepEqual(await preservedHashes(directory),priv.priorHashes);
  const originalRoot=join(directory,`${out}-stores-${run}`),retained=await diagnosticTree(originalRoot);const before=JSON.parse(await bounded(join(originalRoot,'inventory-before.json')));expectedInventory(before);
  const preserve=async()=>{assert.deepEqual(await preservedHashes(directory),priv.priorHashes);assert.deepEqual(await diagnosticTree(originalRoot),retained);for(const [i,p] of paths.entries())assert.equal(sha(await bounded(p)),sha(bytes[i]));};
  const name=`${stem}-remaining`,report={kind:'M3.5d untouched compatibility cases only',version:'6.7.8',run,diagnosticHash,checkpoint:'reserved',excluded:['317','318','324'],cases:[],writes:[],priorEvidencePreserved:false,inventoryPreserved:false,finalFlagsRestored:false,passed:false};const path=join(directory,`${name}.json`);await exclusive(join(directory,`${name}-attempt.json`),{run,approval:remainingApproval,noRetry:true});await exclusive(path,report);const checkpoint=async stage=>{report.checkpoint=stage;await writeFile(path,JSON.stringify(report,null,2)+'\n',{mode:0o600});};const oldBase=process.env.FIREFLY_URL;let compiled;
  try{
    await checkpoint('compile');compiled=await compile();const m=compiled.modules;process.env.FIREFLY_URL=BASE;await preserve();assert.deepEqual(await inventory(api),before);await verifyCreatedDetails(api,priv.fixture);const old=await oldDetails(api);
    const configs=await Promise.all(['317','318'].map(async group=>JSON.parse(await bounded(join(originalRoot,group,'private-config.json')))));for(const [i,c] of configs.entries()){assert.equal(c.config.directory,join(originalRoot,String(317+i)));assert.match(c.readerSecret,/^[a-f0-9]{64}$/);assert.match(c.owner,/^[a-f0-9]{64}$/);}assert.equal(configs[0].readerSecret,configs[1].readerSecret);
    const readers=priv.privateCases.map(p=>m.createBatchReader({base:BASE,token},configs[0].readerSecret,readTransport(p.case,token)));const refs=priv.privateCases.map(p=>p.snapshot);refs[0]=JSON.parse(await bounded(join(configs[0].config.directory,`batch-${restoredOperation}-after-0.json`)));
    const read=async i=>{await guard();const p=priv.privateCases[i],initial=await readers[i].collect(p.request);assert.equal(initial.owner,configs[0].owner);assert.ok(m.sameBatchSnapshot(refs[i],initial.snapshot),'Retained fixture snapshot drift');if(remainingIndices.includes(i))assert.equal(snapshotHash(m.planExpandedStatement(p.snapshot,initial.snapshot,p.request)),approvedRows[i].planDigest,'Reviewed plan drift');return initial;};
    await checkpoint('preflight-all');for(let i=0;i<12;i++)await read(i);for(const [i,c] of configs.entries()){const p=priv.privateCases[i];assert.equal(c.owner,configs[0].owner);const e=m.createBatchExecution(c.config,diagnosticAdapter(readers[i],c.owner,p.request,guard));const r=await e.recover(c.owner,i===0?restoredOperation:stoppedOperation);if(i===0)assert.equal(r.completeAndCurrent,true);else{assert.equal(r.lastReservedObservation,'unchanged');assert.equal(r.snapshotMatchesVerifiedPrefix,true);assert.equal(r.progress.status,'blocked');}}await preserve();assert.deepEqual(await inventory(api),before);
    const storeRoot=join(directory,`${name}-stores-${run}`);await mkdir(storeRoot,{mode:0o700});await exclusive(join(storeRoot,'inventory-before.json'),before);
    for(const i of remainingIndices){const p=priv.privateCases[i],row=approvedRows[i],result={key:row.key,groupId:row.groupId,selectedJournalId:row.journalIds[0],planDigest:row.planDigest,apply:null,undo:null,passed:false};report.cases.push(result);await checkpoint(`${row.key}:preflight`);const initial=await read(i),config={directory:join(storeRoot,row.groupId),storeId:randomUUID(),secret:randomBytes(32).toString('hex')};await mkdir(config.directory,{mode:0o700});await exclusive(join(config.directory,'private-config.json'),{config,readerSecret:configs[0].readerSecret,owner:initial.owner});await m.provisionBatchStore(config);
      const verify=async applied=>{await guard();await preserve();assert.deepEqual(await inventory(api),expectedInventory(before,i,applied));assert.equal(snapshotHash(await oldDetails(api)),snapshotHash(old));};
      const writer=createRemainingWriter({index:i,apply:p.plan.groups[0],token,guard:async cursor=>{requireRemainingApproval(process.env,email);await verify(cursor===1);await guard();},checkpoint:async w=>{if(w.status==='reserved')report.writes.push(w);else{assert.equal(report.writes.at(-1).group,w.group);report.writes.at(-1).status=w.status;}await checkpoint(`${row.key}:put-${w.status}`);},transport:async(url,init)=>{const response=await fetch(url,init);if(response.status!==422)return response;const fields=await validationFields(response);report.writes.at(-1).validation=fields;await checkpoint(`${row.key}:validation-422`);return {status:422,body:null};}});
      const adapter={read:async(owner,req)=>{assert.equal(owner,initial.owner);assert.deepEqual(req,p.request);await guard();return readers[i].read(owner,req);},send:async(owner,candidate)=>{assert.equal(owner,initial.owner);return writer(candidate);}};const reopen=()=>m.createBatchExecution(config,adapter);await executeCase({engine:reopen(),reopen,owner:initial.owner,preview:p.snapshot,request:p.request,index:i,checkpoint:s=>checkpoint(`${row.key}:${s}`),verify,result});refs[i]=JSON.parse(await bounded(join(config.directory,`batch-${result.undo.operationId}-after-0.json`)));const restored=await readers[i].collect(p.request);assert.ok(m.sameBatchSnapshot(refs[i],restored.snapshot));result.passed=true;await checkpoint(`${row.key}:complete`);
    }
    await checkpoint('final-readback');for(let i=0;i<12;i++){await guard();const current=await readers[i].collect(priv.privateCases[i].request);assert.equal(current.owner,configs[0].owner);assert.ok(m.sameBatchSnapshot(refs[i],current.snapshot));}assert.equal(report.writes.length,18);assert.ok(report.writes.every(w=>w.status===200));await guard();await preserve();assert.deepEqual(await inventory(api),before);await verifyCreatedDetails(api,priv.fixture);assert.equal(snapshotHash(await oldDetails(api)),snapshotHash(old));report.priorEvidencePreserved=true;report.inventoryPreserved=true;report.finalFlagsRestored=true;report.passed=true;await checkpoint('complete');
  }catch{report.passed=false;try{await preserve();report.priorEvidencePreserved=true;}catch{report.priorEvidencePreserved=false;}await checkpoint(`blocked-${report.checkpoint}`);}finally{if(oldBase===undefined)delete process.env.FIREFLY_URL;else process.env.FIREFLY_URL=oldBase;if(compiled)await compiled.close().catch(()=>{});}return report;
}

// Separate single-use mixed-deposit trial. Never reopen the rejected PHP reservation for writes.
export const mixedApproval='M3.5D-62c3a73be5c8-324-350-MIXED-ONLY';
const remainingHash='c7614de1c68ec996f10794f5d6e002459a61a04af51a9d1189fb9a3b2b4b3126';
export function requireMixedApproval(env,email){assert.equal(env.LEDGERLY_M35_MIXED_APPROVAL,mixedApproval,'Exact mixed deposit approval required');assert.equal(email,liveEmail);assert.notEqual(env.DEMO,'1');}
export function verifyRemainingReport(bytes){assert.equal(sha(bytes),remainingHash,'Remaining report hash mismatch');const r=JSON.parse(bytes);assert.equal(r.run,run);assert.equal(r.version,'6.7.8');assert.equal(r.diagnosticHash,diagnosticHash);assert.equal(r.checkpoint,'complete');assert.deepEqual(r.excluded,['317','318','324']);for(const k of ['passed','priorEvidencePreserved','inventoryPreserved','finalFlagsRestored'])assert.equal(r[k],true);assert.equal(r.cases.length,9);const ids=new Set();for(const [j,i] of remainingIndices.entries()){const c=r.cases[j],row=approvedRows[i];assert.equal(c.key,row.key);assert.equal(c.groupId,row.groupId);assert.equal(c.selectedJournalId,row.journalIds[0]);assert.equal(c.planDigest,row.planDigest);assert.equal(c.passed,true);for(const op of [c.apply,c.undo]){assert.match(op.operationId,/^[a-f0-9-]{36}$/);assert.ok(!ids.has(op.operationId));ids.add(op.operationId);assert.equal(op.status,'complete');assert.equal(op.recovery.completeAndCurrent,true);assert.equal(op.recovery.snapshotMatchesVerifiedPrefix,true);assert.deepEqual(op.recovery.progress,{status:'complete',rows:[{groupId:row.groupId,status:'verified'}],remaining:[]});}}assert.deepEqual(r.writes,remainingIndices.flatMap(i=>['apply','undo'].map(direction=>({group:approvedRows[i].groupId,direction,status:200}))));return r;}
const omitFields=['amount','currency_id','source_id','destination_id'];
export function createMixedWriter({index,apply,token,guard,checkpoint,transport,derive}){
  assert.equal(index,7,'Only group 324');const pair=casePair(index,apply);assert.equal(typeof derive,'function');let cursor=0,wire;
  // Reuse the existing exact full-candidate gate; transform only the outbound body.
  return createCaseWriter({index,apply,token,checkpoint,guard:async n=>{assert.equal(n,cursor);await guard(n);const full=n===0?pair.apply:pair.undo;const reduced=await derive(n,structuredClone(full));assert.equal(reduced.status,'candidate');const expected=structuredClone(full.body);for(const row of expected.transactions)if(row.reconciled===true)for(const key of omitFields)delete row[key];assert.deepEqual(reduced.body,expected,'Unexpected reduced payload');wire=JSON.stringify(expected);assert.ok(Buffer.byteLength(wire)<=16*1024);},transport:async(url,init)=>{assert.equal(url,`${BASE}/api/v1/transactions/324`);assert.ok(cursor<2&&typeof wire==='string');assert.deepEqual(JSON.parse(init.body),(cursor===0?pair.apply:pair.undo).body);const body=wire;wire=undefined;cursor++;return transport(url,{...init,body});}});
}
export async function runMixedCompatibility({api,guard,email,token,directory}){
  requireMixedApproval(process.env,email);await guard();await check(api);
  const remainingName=`${stem}-remaining`,name=`${stem}-mixed-usd`,i=7,row=approvedRows[i];
  const paths=[`${stem}.json`,`${stem}-private-${run}.json`,`${stem}-attempt.json`,`${out}.json`,`${out}-attempt.json`,`${stem}-failure-diagnostic.json`,`${remainingName}.json`,`${remainingName}-attempt.json`].map(n=>join(directory,n));const bytes=await Promise.all(paths.map(bounded));assert.equal(sha(bytes[0]),fixtureHash);assert.equal(JSON.parse(bytes[2]).run,run);verifyFailedReport(bytes[3]);assert.deepEqual(JSON.parse(bytes[4]),{run,approval,noRetry:true});verifyRemainingDiagnostic(bytes[5]);const remaining=verifyRemainingReport(bytes[6]);assert.deepEqual(JSON.parse(bytes[7]),{run,approval:remainingApproval,noRetry:true});const priv=JSON.parse(bytes[1]);verifyPrivate(priv,JSON.parse(bytes[0]));assert.deepEqual(await preservedHashes(directory),priv.priorHashes);
  const originalRoot=join(directory,`${out}-stores-${run}`),remainingRoot=join(directory,`${remainingName}-stores-${run}`);const roots=[originalRoot,remainingRoot],retained=await Promise.all(roots.map(d=>diagnosticTree(d,1024)));const before=JSON.parse(await bounded(join(originalRoot,'inventory-before.json')));expectedInventory(before);assert.deepEqual(JSON.parse(await bounded(join(remainingRoot,'inventory-before.json'))),before);
  const preserve=async()=>{assert.deepEqual(await preservedHashes(directory),priv.priorHashes);for(const [j,d] of roots.entries())assert.deepEqual(await diagnosticTree(d,1024),retained[j]);for(const [j,p] of paths.entries())assert.equal(sha(await bounded(p)),sha(bytes[j]));};
  const report={kind:'M3.5d exact mixed USD deposit Apply and recorded Undo',version:'6.7.8',run,remainingHash,checkpoint:'reserved',groupId:'324',selectedJournalId:'350',protectedJournalId:'351',cases:[],writes:[],priorEvidencePreserved:false,inventoryPreserved:false,finalFlagsRestored:false,passed:false};const path=join(directory,`${name}.json`);await exclusive(join(directory,`${name}-attempt.json`),{run,approval:mixedApproval,noRetry:true});await exclusive(path,report);const checkpoint=async stage=>{report.checkpoint=stage;await writeFile(path,JSON.stringify(report,null,2)+'\n',{mode:0o600});};const oldBase=process.env.FIREFLY_URL;let compiled;
  try{
    await checkpoint('compile');compiled=await compile();const m=compiled.modules;process.env.FIREFLY_URL=BASE;await preserve();assert.deepEqual(await inventory(api),before);await verifyCreatedDetails(api,priv.fixture);const old=await oldDetails(api);
    const configs=await Promise.all(['317','318'].map(async group=>JSON.parse(await bounded(join(originalRoot,group,'private-config.json')))));for(const [j,c] of configs.entries()){assert.equal(c.config.directory,join(originalRoot,String(317+j)));assert.match(c.readerSecret,/^[a-f0-9]{64}$/);assert.match(c.owner,/^[a-f0-9]{64}$/);}assert.equal(configs[0].readerSecret,configs[1].readerSecret);
    const readers=priv.privateCases.map(p=>m.createBatchReader({base:BASE,token},configs[0].readerSecret,readTransport(p.case,token))),refs=priv.privateCases.map(p=>p.snapshot);refs[0]=JSON.parse(await bounded(join(configs[0].config.directory,`batch-${restoredOperation}-after-0.json`)));
    for(const [j,k] of remainingIndices.entries()){const c=remaining.cases[j];refs[k]=JSON.parse(await bounded(join(remainingRoot,c.groupId,`batch-${c.undo.operationId}-after-0.json`)));}
    const read=async k=>{await guard();const p=priv.privateCases[k],fresh=await readers[k].collect(p.request);assert.equal(fresh.owner,configs[0].owner);return fresh;};
    const verifyAll=async()=>{for(let k=0;k<12;k++){const fresh=await read(k);assert.ok(m.sameBatchSnapshot(refs[k],fresh.snapshot),'Retained fixture snapshot drift');}};
    await checkpoint('preflight-all');await verifyAll();for(const [j,c] of configs.entries()){const p=priv.privateCases[j];assert.equal(c.owner,configs[0].owner);const e=m.createBatchExecution(c.config,diagnosticAdapter(readers[j],c.owner,p.request,guard));const r=await e.recover(c.owner,j===0?restoredOperation:stoppedOperation);if(j===0)assert.equal(r.completeAndCurrent,true);else{assert.equal(r.lastReservedObservation,'unchanged');assert.equal(r.snapshotMatchesVerifiedPrefix,true);assert.equal(r.progress.status,'blocked');}}
    const p=priv.privateCases[i],initial=await read(i);assert.ok(m.sameBatchSnapshot(p.snapshot,initial.snapshot));assert.equal(snapshotHash(m.planExpandedStatement(p.snapshot,initial.snapshot,p.request)),row.planDigest);await preserve();assert.deepEqual(await inventory(api),before);
    const storeRoot=join(directory,`${name}-stores-${run}`);await mkdir(storeRoot,{mode:0o700});await exclusive(join(storeRoot,'inventory-before.json'),before);const config={directory:join(storeRoot,row.groupId),storeId:randomUUID(),secret:randomBytes(32).toString('hex')};await mkdir(config.directory,{mode:0o700});await exclusive(join(config.directory,'private-config.json'),{config,readerSecret:configs[0].readerSecret,owner:initial.owner});await m.provisionBatchStore(config);
    const result={key:row.key,groupId:row.groupId,selectedJournalId:row.journalIds[0],planDigest:row.planDigest,apply:null,undo:null,passed:false};report.cases.push(result);
    const verify=async applied=>{await guard();await preserve();assert.deepEqual(await inventory(api),expectedInventory(before,i,applied));assert.equal(snapshotHash(await oldDetails(api)),snapshotHash(old));};
    const writer=createMixedWriter({index:i,apply:p.plan.groups[0],token,guard:async cursor=>{requireMixedApproval(process.env,email);await verify(cursor===1);await guard();},derive:async(cursor,reviewed)=>{
      const operation=cursor===0?result.apply:result.undo;assert.ok(operation?.operationId);const reserved=JSON.parse(await bounded(join(config.directory,`batch-${operation.operationId}-before-0.json`)));const fresh=await read(i);assert.ok(m.sameBatchSnapshot(reserved,fresh.snapshot),'Reserved snapshot drift');if(cursor===0)assert.ok(m.sameBatchSnapshot(p.snapshot,fresh.snapshot));else{assert.equal(result.apply.recovery.completeAndCurrent,true);const after=JSON.parse(await bounded(join(config.directory,`batch-${result.apply.operationId}-after-0.json`)));assert.ok(m.sameBatchSnapshot(after,fresh.snapshot));}
      return m.planMixedDepositWireBody({direction:cursor===0?'apply':'undo',before:p.snapshot.groups[0],fresh:fresh.snapshot.groups[0],originalApply:p.plan.groups[0],reviewed,originalAssociations:p.snapshot.associations[0],freshAssociations:fresh.snapshot.associations[0]});
    },checkpoint:async w=>{if(w.status==='reserved')report.writes.push(w);else{assert.equal(report.writes.at(-1).group,w.group);report.writes.at(-1).status=w.status;}await checkpoint(`put-${w.status}`);},transport:async(url,init)=>{const response=await fetch(url,init);if(response.status!==422)return response;report.writes.at(-1).validation=await validationFields(response);await checkpoint('validation-422');return {status:422,body:null};}});
    const adapter={read:async(owner,req)=>{assert.equal(owner,initial.owner);assert.deepEqual(req,p.request);await guard();return readers[i].read(owner,req);},send:async(owner,candidate)=>{assert.equal(owner,initial.owner);return writer(candidate);}};const reopen=()=>m.createBatchExecution(config,adapter);await executeCase({engine:reopen(),reopen,owner:initial.owner,preview:p.snapshot,request:p.request,index:i,checkpoint,verify,result});refs[i]=JSON.parse(await bounded(join(config.directory,`batch-${result.undo.operationId}-after-0.json`)));result.passed=true;
    await checkpoint('final-readback');await verifyAll();assert.deepEqual(report.writes,[{group:'324',direction:'apply',status:200},{group:'324',direction:'undo',status:200}]);await verify(false);await verifyCreatedDetails(api,priv.fixture);report.priorEvidencePreserved=true;report.inventoryPreserved=true;report.finalFlagsRestored=true;report.passed=true;await checkpoint('complete');
  }catch{report.passed=false;try{await preserve();report.priorEvidencePreserved=true;}catch{report.priorEvidencePreserved=false;}await checkpoint(`blocked-${report.checkpoint}`);}finally{if(oldBase===undefined)delete process.env.FIREFLY_URL;else process.env.FIREFLY_URL=oldBase;if(compiled)await compiled.close().catch(()=>{});}return report;
}

// Fresh PHP equivalent: creation only. Never reuse group 318 or its store.
const phpName=`${stem}-mixed-php-fixture`;
const usdHash='c0031786e2bf8498433546ac46bfdb19b82e52420a9e7c389608b68e49e4a55e';
export const phpFixtureApproval='M3.5D-FRESH-PHP-2-ACCOUNTS-1-SPLIT-ONLY';
export function requirePhpFixtureApproval(env,email){assert.equal(env.LEDGERLY_M35_PHP_FIXTURE_APPROVAL,phpFixtureApproval,'Exact fresh PHP fixture approval required');assert.equal(email,liveEmail);assert.notEqual(env.DEMO,'1');}
export function verifyMixedUsdReport(bytes){assert.equal(sha(bytes),usdHash,'Mixed USD evidence hash mismatch');const r=JSON.parse(bytes);assert.equal(r.run,run);assert.equal(r.version,'6.7.8');assert.equal(r.remainingHash,remainingHash);assert.equal(r.checkpoint,'complete');assert.equal(r.groupId,'324');assert.equal(r.selectedJournalId,'350');assert.equal(r.protectedJournalId,'351');for(const k of ['passed','priorEvidencePreserved','inventoryPreserved','finalFlagsRestored'])assert.equal(r[k],true);assert.equal(r.cases.length,1);const c=r.cases[0];assert.equal(c.groupId,'324');assert.equal(c.selectedJournalId,'350');assert.equal(c.planDigest,approvedRows[7].planDigest);assert.equal(c.passed,true);for(const op of [c.apply,c.undo]){assert.equal(op.status,'complete');assert.equal(op.recovery.completeAndCurrent,true);assert.equal(op.recovery.snapshotMatchesVerifiedPrefix,true);assert.deepEqual(op.recovery.progress,{status:'complete',rows:[{groupId:'324',status:'verified'}],remaining:[]});}assert.notEqual(c.apply.operationId,c.undo.operationId);assert.deepEqual(r.writes,['apply','undo'].map(direction=>({group:'324',direction,status:200})));return r;}
export function phpFixtureSpec(){return {...matrix()[1],opening:'0.00',closing:'100.00',statementEndingBalance:'100.00'};}
const freshId=v=>typeof v==='string'&&/^[1-9]\d{0,15}$/.test(v);
export function phpDepositBody(prefix,source,account){assert.match(prefix,/^Parity M35C [a-f0-9]{12} $/);assert.notEqual(prefix,`Parity M35C ${run} `);assert.ok(freshId(source)&&freshId(account)&&source!==account);const spec=phpFixtureSpec(),title=prefix+spec.key;return {group_title:title,apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,transactions:spec.amounts.map((amount,order)=>({type:'deposit',date:spec.date,amount,currency_code:'PHP',description:`${title} journal ${order+1}`,source_id:source,destination_id:account,reconciled:spec.flags[order],order}))};}
export async function createPhpMixedFixture({api,raw,guard,prefix,before,checkpoint}){
  assert.notEqual(prefix,`Parity M35C ${run} `);assert.match(prefix,/^Parity M35C [a-f0-9]{12} $/);assert.ok(!before.accounts.some(a=>a.name?.startsWith(prefix))&&!before.groups.some(g=>g.group_title?.startsWith(prefix)));const accounts=new Set(before.accounts.map(a=>a.id)),groups=new Set(before.groups.map(g=>g.id)),journals=new Set(before.groups.flatMap(g=>g.transactions.map(j=>j.transaction_journal_id)));let call=0;
  async function post(path,body,known){assert.equal(path,call<2?'accounts':'transactions');assert.ok(call<3);await guard();await checkpoint({call:++call,path,status:'reserved'});const res=await raw(path,'POST',body);await checkpoint({call,path,status:res.status});assert.equal(res.status,200,'Creation rejected; do not retry');const key=res.data?.data?.id;assert.ok(freshId(key)&&!known.has(key),'Reused or invalid resource');known.add(key);await checkpoint({call,path,id:key});const r=(await api(`${path}/${key}`))?.data;assert.equal(r?.id,key);return r;}
  const createdAccounts=[];for(const role of ['statement','revenue']){const body=accountBody(prefix,'PHP',role),r=await post('accounts',body,accounts);for(const [k,v] of Object.entries(body)){if(k==='virtual_balance')money(r.attributes[k],v,'Virtual balance');else assert.equal(r.attributes[k],v);}if(role==='statement')assert.equal(r.attributes.currency_decimal_places,2);createdAccounts.push({id:r.id,body});}
  const [account,source]=createdAccounts.map(a=>a.id),body=phpDepositBody(prefix,source,account),r=await post('transactions',body,groups),a=r.attributes;assert.equal(a.group_title,body.group_title);assert.equal(a.user,'1');assert.equal(a.user_group,'1');assert.equal(a.transactions.length,2);const journalIds=[];for(const [i,j] of a.transactions.entries()){assert.ok(freshId(j.transaction_journal_id)&&!journals.has(j.transaction_journal_id));journals.add(j.transaction_journal_id);journalIds.push(j.transaction_journal_id);for(const k of ['type','date','currency_code','description','source_id','destination_id','reconciled','order'])assert.equal(j[k],body.transactions[i][k]);money(j.amount,body.transactions[i].amount,'Fixture amount');assert.equal(j.notes,null);assert.equal(j.foreign_amount,null);}assert.equal(call,3);return {prefix,accountIds:[account,source],createdAccounts,cases:[{spec:phpFixtureSpec(),groupId:r.id,journalIds,accountId:account,endpoints:[source,account].sort(),titlePreserved:true,actualTitle:a.group_title,expectedTransactions:body.transactions}]};
}
export function verifyPhpInventory(before,after,fixture){const [c]=fixture.cases;assert.equal(fixture.cases.length,1);assert.equal(new Set(fixture.accountIds).size,2);assert.equal(after.accounts.length,before.accounts.length+2);assert.equal(after.groups.length,before.groups.length+1);assert.ok(fixture.accountIds.every(id=>after.accounts.some(a=>a.id===id)));assert.deepEqual(after.accounts.filter(a=>!fixture.accountIds.includes(a.id)),before.accounts);assert.deepEqual(after.groups.filter(g=>g.id!==c.groupId),before.groups);const g=after.groups.find(g=>g.id===c.groupId);assert.ok(g);assert.equal(g.group_title,c.actualTitle);assert.deepEqual(g.transactions.map(j=>j.transaction_journal_id),c.journalIds);assert.deepEqual(g.transactions.map(j=>j.reconciled),[false,true]);}
async function phpPriorTree(directory){const {readdir}=await import('node:fs/promises');const result={};for(const n of (await readdir(directory)).filter(n=>n.startsWith(stem)&&!n.startsWith(phpName)).sort()){const p=join(directory,n),s=await lstat(p);assert.ok(!s.isSymbolicLink());result[n]=s.isDirectory()?await diagnosticTree(p,1024):sha(await bounded(p));}return result;}
async function phpList(api,path){const {collectProbeList}=await import('./transaction-links-contract.mjs');let basis;const r=await collectProbeList(async p=>({status:200,data:await api(p)}),path,v=>{if(Object.hasOwn(v,'countBasis'))basis=v.countBasis;});assert.ok(r.rows&&['rows','journals'].includes(basis));return r.rows;}
export async function runPhpMixedFixture({api,raw,guard,email,token,directory}){
  requirePhpFixtureApproval(process.env,email);await guard();await check(api);
  const bytes=await Promise.all([`${stem}.json`,`${stem}-private-${run}.json`,`${out}.json`,`${stem}-failure-diagnostic.json`,`${stem}-remaining.json`,`${stem}-mixed-usd.json`].map(n=>bounded(join(directory,n))));assert.equal(sha(bytes[0]),fixtureHash);const priv=JSON.parse(bytes[1]);verifyPrivate(priv,JSON.parse(bytes[0]));verifyFailedReport(bytes[2]);verifyRemainingDiagnostic(bytes[3]);const remaining=verifyRemainingReport(bytes[4]),usd=verifyMixedUsdReport(bytes[5]);assert.deepEqual(await preservedHashes(directory),priv.priorHashes);
  const roots=[`${out}-stores-${run}`,`${stem}-remaining-stores-${run}`,`${stem}-mixed-usd-stores-${run}`].map(n=>join(directory,n));const before=JSON.parse(await bounded(join(roots[0],'inventory-before.json')));expectedInventory(before);for(const root of roots.slice(1))assert.deepEqual(JSON.parse(await bounded(join(root,'inventory-before.json'))),before);assert.deepEqual(await inventory(api),before);
  for(const [name,approved] of [[out,approval],[`${stem}-remaining`,remainingApproval],[`${stem}-mixed-usd`,mixedApproval]])assert.deepEqual(JSON.parse(await bounded(join(directory,`${name}-attempt.json`))),{run,approval:approved,noRetry:true});assert.equal(JSON.parse(await bounded(join(directory,`${stem}-attempt.json`))).run,run);
  const retained=await phpPriorTree(directory),preserve=async()=>{assert.deepEqual(await preservedHashes(directory),priv.priorHashes);assert.deepEqual(await phpPriorTree(directory),retained);};
  const newRun=randomBytes(6).toString('hex'),prefix=`Parity M35C ${newRun} `,report={kind:'M3.5d fresh PHP mixed deposit fixture only',version:'6.7.8',run:newRun,priorRun:run,usdHash,checkpoint:'reserved',setup:[],fixtureCreated:false,priorInventoryPreserved:false,priorEvidencePreserved:false,priorSnapshotsPreserved:false,passed:false};const path=join(directory,`${phpName}.json`);await exclusive(join(directory,`${phpName}-attempt.json`),{run:newRun,approval:phpFixtureApproval,noRetry:true});await exclusive(path,report);const checkpoint=async stage=>{report.checkpoint=stage;await writeFile(path,JSON.stringify(report,null,2)+'\n',{mode:0o600});};const oldBase=process.env.FIREFLY_URL;let compiled;
  try{await checkpoint('compile');compiled=await compile();const m=compiled.modules;process.env.FIREFLY_URL=BASE;await preserve();await verifyCreatedDetails(api,priv.fixture);const old=await oldDetails(api);const configs=await Promise.all(['317','318'].map(g=>bounded(join(roots[0],g,'private-config.json')).then(JSON.parse)));for(const [j,c] of configs.entries()){assert.equal(c.config.directory,join(roots[0],String(317+j)));assert.match(c.readerSecret,/^[a-f0-9]{64}$/);assert.match(c.owner,/^[a-f0-9]{64}$/);}assert.equal(configs[0].readerSecret,configs[1].readerSecret);assert.equal(configs[0].owner,configs[1].owner);
    const refs=priv.privateCases.map(p=>p.snapshot);refs[0]=JSON.parse(await bounded(join(configs[0].config.directory,`batch-${restoredOperation}-after-0.json`)));for(const [j,k] of remainingIndices.entries()){const c=remaining.cases[j];refs[k]=JSON.parse(await bounded(join(roots[1],c.groupId,`batch-${c.undo.operationId}-after-0.json`)));}refs[7]=JSON.parse(await bounded(join(roots[2],'324',`batch-${usd.cases[0].undo.operationId}-after-0.json`)));
    const readers=priv.privateCases.map(p=>m.createBatchReader({base:BASE,token},configs[0].readerSecret,readTransport(p.case,token)));const verifyAll=async()=>{for(const [i,p] of priv.privateCases.entries()){await guard();const fresh=await readers[i].collect(p.request);assert.equal(fresh.owner,configs[0].owner);assert.ok(m.sameBatchSnapshot(refs[i],fresh.snapshot),'Retained fixture drift');}for(const [j,c] of configs.entries()){const p=priv.privateCases[j],e=m.createBatchExecution(c.config,diagnosticAdapter(readers[j],c.owner,p.request,guard)),r=await e.recover(c.owner,j===0?restoredOperation:stoppedOperation);if(j===0)assert.equal(r.completeAndCurrent,true);else{assert.equal(r.progress.status,'blocked');assert.equal(r.lastReservedObservation,'unchanged');assert.equal(r.snapshotMatchesVerifiedPrefix,true);}}};
    await checkpoint('preflight-all');await verifyAll();const {assertAdministration}=await import('./reconciliation-batch-fixture.mjs');assertAdministration(await phpList(api,'user-groups'));assert.equal((await phpList(api,'currencies')).filter(r=>r.attributes.code==='PHP'&&r.attributes.enabled===true&&r.attributes.decimal_places===2).length,1);await preserve();assert.deepEqual(await inventory(api),before);
    await checkpoint('creating');const fixture=await createPhpMixedFixture({api,raw,prefix,before,guard:async()=>{requirePhpFixtureApproval(process.env,email);await guard();assertAdministration(await phpList(api,'user-groups'));},checkpoint:async x=>{report.setup.push(x);await checkpoint('creating');}});report.fixtureCreated=true;const c=fixture.cases[0],request=requestFor(c);report.accountIds=fixture.accountIds;report.groupId=c.groupId;report.journalIds=c.journalIds;report.initialFlags=c.spec.flags;report.opening=c.spec.opening;report.closing=c.spec.closing;report.statementEndingBalance=c.spec.statementEndingBalance;report.range=c.spec.range;await checkpoint('read-only-review');const fresh=await m.createBatchReader({base:BASE,token},configs[0].readerSecret,readTransport(c,token)).collect(request);assert.equal(fresh.owner,configs[0].owner);const snapshot=fresh.snapshot,plan=m.planExpandedStatement(snapshot,snapshot,request);Object.assign(report,assessCase(c,snapshot,plan));assert.equal(report.candidateForFutureReview,true);await verifyCreatedDetails(api,fixture);verifyPhpInventory(before,await inventory(api),fixture);report.priorInventoryPreserved=true;await verifyAll();assert.equal(snapshotHash(await oldDetails(api)),snapshotHash(old));report.priorSnapshotsPreserved=true;await preserve();report.priorEvidencePreserved=true;await exclusive(join(directory,`${phpName}-private-${newRun}.json`),{fixture,request,snapshot,plan,before,retained,priorHashes:priv.priorHashes});report.passed=true;await checkpoint('complete');
  }catch{report.passed=false;await checkpoint(`blocked-${report.checkpoint}`);}finally{if(oldBase===undefined)delete process.env.FIREFLY_URL;else process.env.FIREFLY_URL=oldBase;if(compiled)await compiled.close().catch(()=>{});}return report;
}

// Fresh PHP round trip: distinct approval, immutable prior evidence, only group 329.
const phpRun='618216a02461',phpPrefix=`Parity M35C ${phpRun} `;
const phpHash='870a5971041381904d935677ecd3f0afc3b685e71e00c4bd8f4ee260c67e5d3d';
const phpDigest='231694ac2bfea666210ea807dc9af5e575e36c3dd578ff0cf4f724ac287e0043';
const phpLiveName=`${phpName}-apply-undo`;
export const phpLiveApproval='M3.5D-618216a02461-329-358-MIXED-ONLY';
export function requirePhpLiveApproval(env,email){assert.equal(env.LEDGERLY_M35_PHP_LIVE_APPROVAL,phpLiveApproval,'Exact PHP live approval required');assert.equal(email,liveEmail);assert.notEqual(env.DEMO,'1');}
export function verifyPhpFixtureReport(bytes){assert.equal(sha(bytes),phpHash,'PHP fixture evidence hash mismatch');const r=JSON.parse(bytes);assert.equal(r.kind,'M3.5d fresh PHP mixed deposit fixture only');assert.equal(r.version,'6.7.8');assert.equal(r.run,phpRun);assert.equal(r.priorRun,run);assert.equal(r.usdHash,usdHash);assert.equal(r.checkpoint,'complete');for(const k of ['fixtureCreated','priorInventoryPreserved','priorEvidencePreserved','priorSnapshotsPreserved','passed','candidateForFutureReview'])assert.equal(r[k],true);assert.deepEqual(r.accountIds,['425','426']);assert.equal(r.groupId,'329');assert.deepEqual(r.journalIds,['358','359']);assert.deepEqual(r.initialFlags,[false,true]);for(const k of ['opening','closing','statementEndingBalance','range'])assert.deepEqual(r[k],phpFixtureSpec()[k]);assert.equal(r.reader,'passed');assert.equal(r.planner,'candidate');assert.equal(r.reason,null);assert.equal(r.planDigest,phpDigest);assert.deepEqual(r.setup,['425','426','329'].flatMap((id,i)=>{const base={call:i+1,path:i<2?'accounts':'transactions'};return [{...base,status:'reserved'},{...base,status:200},{...base,id}];}));return r;}
export function phpPair(apply){const body=phpDepositBody(phpPrefix,'426','425');assert.deepEqual(Object.keys(apply).sort(),['body','groupId','journalIds','status']);assert.equal(apply.status,'candidate');assert.equal(apply.groupId,'329');assert.deepEqual(apply.journalIds,['358']);assert.deepEqual(Object.keys(apply.body).sort(),['apply_rules','fire_webhooks','group_title','transactions']);assert.equal(apply.body.group_title,body.group_title);assert.equal(apply.body.apply_rules,false);assert.equal(apply.body.fire_webhooks,false);assert.equal(apply.body.transactions.length,2);for(const [i,t] of apply.body.transactions.entries()){assert.deepEqual(Object.keys(t).sort(),['amount','currency_id','date','description','destination_id','notes','order','reconciled','source_id','transaction_journal_id','type']);for(const k of ['type','date','description','order','source_id','destination_id'])assert.equal(t[k],body.transactions[i][k]);assert.equal(t.transaction_journal_id,String(358+i));assert.equal(t.reconciled,true);money(t.amount,body.transactions[i].amount,'Approved amount');assert.equal(t.notes,null);assert.match(t.currency_id,/^[1-9]\d{0,15}$/);}assert.equal(new Set(apply.body.transactions.map(t=>t.currency_id)).size,1);const undo=structuredClone(apply);undo.body.transactions[0].reconciled=false;return {apply:structuredClone(apply),undo};}
export function phpProjectedInventory(before,applied){const next=structuredClone(before),groups=next.groups.filter(g=>g.id==='329');assert.equal(groups.length,1);const g=groups[0];assert.deepEqual(g.transactions.map(j=>j.transaction_journal_id),['358','359']);assert.deepEqual(g.transactions.map(j=>j.reconciled),[false,true]);assert.equal(typeof applied,'boolean');g.transactions[0].reconciled=applied;return next;}
export function createPhpLiveWriter({apply,token,guard,checkpoint,transport,derive}){const pair=phpPair(apply),ordered=[pair.apply,pair.undo];assert.ok(typeof token==='string'&&/^[\x21-\x7e]{1,3000}$/.test(token));for(const f of [guard,checkpoint,transport,derive])assert.equal(typeof f,'function');let cursor=0,busy=false,halted=false;return async candidate=>{assert.ok(!busy&&!halted&&cursor<2,'PHP writer unavailable');busy=true;try{const n=cursor,full=ordered[n];assert.equal(snapshotHash(candidate),snapshotHash(full),'Unapproved candidate');await guard(n);const reduced=await derive(n,structuredClone(full));assert.equal(reduced.status,'candidate');const expected=structuredClone(full.body);for(const row of expected.transactions)if(row.reconciled===true)for(const key of omitFields)delete row[key];assert.deepEqual(reduced.body,expected,'Unexpected reduced payload');const body=JSON.stringify(expected);assert.ok(Buffer.byteLength(body)<=16*1024);const direction=n===0?'apply':'undo';await checkpoint({group:'329',direction,status:'reserved'});cursor++;const response=await transport(`${BASE}/api/v1/transactions/329`,{method:'PUT',redirect:'manual',cache:'no-store',headers:{Authorization:`Bearer ${token}`,Accept:'application/json','Content-Type':'application/json','X-Trace-Id':randomUUID()},body,signal:AbortSignal.timeout(15000)});await checkpoint({group:'329',direction,status:response.status});if(response.body)await response.body.cancel();assert.equal(response.status,200,'Write unverified');}catch{halted=true;throw Error('PHP mixed write stopped; no retry');}finally{busy=false;}};}
function requirePhpReview(review,direction){assert.equal(review.direction,direction);assert.equal(review.accountId,'425');assert.deepEqual(review.range,phpFixtureSpec().range);assert.equal(review.statementEndingBalance,'100.00');assert.equal(review.currency,'PHP');assert.equal(review.groups.length,1);const g=review.groups[0];assert.equal(g.groupId,'329');assert.equal(g.title,phpPrefix+'PHP-deposit-split');assert.deepEqual(g.journalIds,['358']);assert.deepEqual(g.rows.map(j=>[j.journalId,j.selected,j.reconciled]),[['358',true,direction==='apply'],['359',false,true]]);}
export async function executePhpCase({engine,reopen,owner,preview,request,checkpoint,verify,result}){const a=await engine.reviewApply(owner,preview,request);requirePhpReview(a,'apply');result.apply={operationId:a.operationId,status:'reviewed'};await checkpoint('apply-reviewed');const ar=await engine.confirm(owner,a.token);result.apply.status=ar.status;await checkpoint('apply-returned');assert.equal(ar.status,'complete');assert.equal(ar.operationId,a.operationId);result.apply.recovery=await engine.recover(owner,a.operationId);assert.equal(result.apply.recovery.completeAndCurrent,true);assert.deepEqual(result.apply.recovery.progress,{status:'complete',rows:[{groupId:'329',status:'verified'}],remaining:[]});await verify(true);await checkpoint('apply-verified');const next=reopen(),u=await next.reviewUndo(owner,a.operationId);requirePhpReview(u,'undo');assert.notEqual(u.operationId,a.operationId);result.undo={operationId:u.operationId,status:'reviewed'};await checkpoint('undo-reviewed');const ur=await next.confirm(owner,u.token);result.undo.status=ur.status;await checkpoint('undo-returned');assert.equal(ur.status,'complete');assert.equal(ur.operationId,u.operationId);result.undo.recovery=await next.recover(owner,u.operationId);assert.equal(result.undo.recovery.completeAndCurrent,true);assert.deepEqual(result.undo.recovery.progress,{status:'complete',rows:[{groupId:'329',status:'verified'}],remaining:[]});await verify(false);await checkpoint('undo-verified');}
async function phpLiveTree(directory){const {readdir}=await import('node:fs/promises');const result={};for(const n of (await readdir(directory)).filter(n=>n.startsWith(stem)&&!n.startsWith(phpLiveName)).sort()){const p=join(directory,n),s=await lstat(p);assert.ok(!s.isSymbolicLink());result[n]=s.isDirectory()?await diagnosticTree(p,1024):sha(await bounded(p));}return result;}
export async function runPhpMixedLive({api,guard,email,token,directory}){
  requirePhpLiveApproval(process.env,email);await guard();await check(api);
  const bytes=await Promise.all([`${stem}.json`,`${stem}-private-${run}.json`,`${out}.json`,`${stem}-failure-diagnostic.json`,`${stem}-remaining.json`,`${stem}-mixed-usd.json`,`${phpName}.json`,`${phpName}-private-${phpRun}.json`].map(n=>bounded(join(directory,n))));assert.equal(sha(bytes[0]),fixtureHash);const priv=JSON.parse(bytes[1]);verifyPrivate(priv,JSON.parse(bytes[0]));verifyFailedReport(bytes[2]);verifyRemainingDiagnostic(bytes[3]);const remaining=verifyRemainingReport(bytes[4]),usd=verifyMixedUsdReport(bytes[5]);verifyPhpFixtureReport(bytes[6]);const p=JSON.parse(bytes[7]),f=p.fixture,c=f.cases[0];assert.equal(f.prefix,phpPrefix);assert.deepEqual(f.accountIds,['425','426']);assert.deepEqual(f.createdAccounts,['statement','revenue'].map((role,i)=>({id:String(425+i),body:accountBody(phpPrefix,'PHP',role)})));assert.equal(f.cases.length,1);assert.deepEqual(c,{spec:phpFixtureSpec(),groupId:'329',journalIds:['358','359'],accountId:'425',endpoints:['425','426'],titlePreserved:true,actualTitle:phpPrefix+'PHP-deposit-split',expectedTransactions:phpDepositBody(phpPrefix,'426','425').transactions});assert.deepEqual(p.request,requestFor(c));assert.equal(snapshotHash(p.plan),phpDigest);assert.equal(assessCase(c,p.snapshot,p.plan).candidateForFutureReview,true);phpPair(p.plan.groups[0]);assert.deepEqual(p.priorHashes,priv.priorHashes);assert.deepEqual(await preservedHashes(directory),priv.priorHashes);assert.deepEqual(await phpPriorTree(directory),p.retained);
  const roots=[`${out}-stores-${run}`,`${stem}-remaining-stores-${run}`,`${stem}-mixed-usd-stores-${run}`].map(n=>join(directory,n));const original=JSON.parse(await bounded(join(roots[0],'inventory-before.json')));expectedInventory(original);assert.deepEqual(original,p.before);for(const r of roots.slice(1))assert.deepEqual(JSON.parse(await bounded(join(r,'inventory-before.json'))),original);
  for(const [name,approved,runId] of [[out,approval,run],[`${stem}-remaining`,remainingApproval,run],[`${stem}-mixed-usd`,mixedApproval,run],[phpName,phpFixtureApproval,phpRun]])assert.deepEqual(JSON.parse(await bounded(join(directory,`${name}-attempt.json`))),{run:runId,approval:approved,noRetry:true});assert.equal(JSON.parse(await bounded(join(directory,`${stem}-attempt.json`))).run,run);
  const before=await inventory(api);verifyPhpInventory(original,before,f);const retained=await phpLiveTree(directory),preserve=async()=>{assert.deepEqual(await preservedHashes(directory),priv.priorHashes);assert.deepEqual(await phpLiveTree(directory),retained);};
  const report={kind:'M3.5d exact fresh PHP mixed deposit Apply and recorded Undo',version:'6.7.8',run:phpRun,priorRun:run,fixtureHash:phpHash,checkpoint:'reserved',groupId:'329',selectedJournalId:'358',protectedJournalId:'359',cases:[],writes:[],priorEvidencePreserved:false,inventoryPreserved:false,finalFlagsRestored:false,passed:false},path=join(directory,`${phpLiveName}.json`);await exclusive(join(directory,`${phpLiveName}-attempt.json`),{run:phpRun,approval:phpLiveApproval,noRetry:true});await exclusive(path,report);const checkpoint=async stage=>{report.checkpoint=stage;await writeFile(path,JSON.stringify(report,null,2)+'\n',{mode:0o600});};const oldBase=process.env.FIREFLY_URL;let compiled;
  try{await checkpoint('compile');compiled=await compile();const m=compiled.modules;process.env.FIREFLY_URL=BASE;await preserve();await verifyCreatedDetails(api,priv.fixture);await verifyCreatedDetails(api,f);const old=await oldDetails(api);
    const configs=await Promise.all(['317','318'].map(g=>bounded(join(roots[0],g,'private-config.json')).then(JSON.parse)));for(const [j,conf] of configs.entries()){assert.equal(conf.config.directory,join(roots[0],String(317+j)));assert.match(conf.readerSecret,/^[a-f0-9]{64}$/);assert.match(conf.owner,/^[a-f0-9]{64}$/);}assert.equal(configs[0].readerSecret,configs[1].readerSecret);assert.equal(configs[0].owner,configs[1].owner);
    const refs=priv.privateCases.map(q=>q.snapshot);refs[0]=JSON.parse(await bounded(join(configs[0].config.directory,`batch-${restoredOperation}-after-0.json`)));for(const [j,k] of remainingIndices.entries()){const x=remaining.cases[j];refs[k]=JSON.parse(await bounded(join(roots[1],x.groupId,`batch-${x.undo.operationId}-after-0.json`)));}refs[7]=JSON.parse(await bounded(join(roots[2],'324',`batch-${usd.cases[0].undo.operationId}-after-0.json`)));
    const readers=priv.privateCases.map(q=>m.createBatchReader({base:BASE,token},configs[0].readerSecret,readTransport(q.case,token)));const verifyAll=async()=>{for(const [i,q] of priv.privateCases.entries()){await guard();const fresh=await readers[i].collect(q.request);assert.equal(fresh.owner,configs[0].owner);assert.ok(m.sameBatchSnapshot(refs[i],fresh.snapshot),'Retained fixture drift');}for(const [j,conf] of configs.entries()){const q=priv.privateCases[j],e=m.createBatchExecution(conf.config,diagnosticAdapter(readers[j],conf.owner,q.request,guard)),r=await e.recover(conf.owner,j===0?restoredOperation:stoppedOperation);if(j===0)assert.equal(r.completeAndCurrent,true);else{assert.equal(r.progress.status,'blocked');assert.equal(r.lastReservedObservation,'unchanged');assert.equal(r.snapshotMatchesVerifiedPrefix,true);}}};
    const reader=m.createBatchReader({base:BASE,token},configs[0].readerSecret,readTransport(c,token)),read=async()=>{await guard();const fresh=await reader.collect(p.request);assert.equal(fresh.owner,configs[0].owner);return fresh;};await checkpoint('preflight-all');await verifyAll();const initial=await read();assert.ok(m.sameBatchSnapshot(p.snapshot,initial.snapshot));assert.equal(snapshotHash(m.planExpandedStatement(p.snapshot,initial.snapshot,p.request)),phpDigest);await preserve();assert.deepEqual(await inventory(api),before);
    const storeRoot=join(directory,`${phpLiveName}-stores-${phpRun}`);await mkdir(storeRoot,{mode:0o700});await exclusive(join(storeRoot,'inventory-before.json'),before);const config={directory:join(storeRoot,'329'),storeId:randomUUID(),secret:randomBytes(32).toString('hex')};await mkdir(config.directory,{mode:0o700});await exclusive(join(config.directory,'private-config.json'),{config,readerSecret:configs[0].readerSecret,owner:initial.owner});await m.provisionBatchStore(config);
    const result={key:'PHP-deposit-split',groupId:'329',selectedJournalId:'358',planDigest:phpDigest,apply:null,undo:null,passed:false};report.cases.push(result);
    const verify=async applied=>{await guard();await preserve();assert.deepEqual(await inventory(api),phpProjectedInventory(before,applied));assert.equal(snapshotHash(await oldDetails(api)),snapshotHash(old));};
    const writer=createPhpLiveWriter({apply:p.plan.groups[0],token,guard:async cursor=>{requirePhpLiveApproval(process.env,email);await verify(cursor===1);await guard();},derive:async(cursor,reviewed)=>{const op=cursor===0?result.apply:result.undo;assert.ok(op?.operationId);const reserved=JSON.parse(await bounded(join(config.directory,`batch-${op.operationId}-before-0.json`))),fresh=await read();assert.ok(m.sameBatchSnapshot(reserved,fresh.snapshot),'Reserved snapshot drift');if(cursor===0)assert.ok(m.sameBatchSnapshot(p.snapshot,fresh.snapshot));else{assert.equal(result.apply.recovery.completeAndCurrent,true);const after=JSON.parse(await bounded(join(config.directory,`batch-${result.apply.operationId}-after-0.json`)));assert.ok(m.sameBatchSnapshot(after,fresh.snapshot));}return m.planMixedDepositWireBody({direction:cursor===0?'apply':'undo',before:p.snapshot.groups[0],fresh:fresh.snapshot.groups[0],originalApply:p.plan.groups[0],reviewed,originalAssociations:p.snapshot.associations[0],freshAssociations:fresh.snapshot.associations[0]});},checkpoint:async w=>{if(w.status==='reserved')report.writes.push(w);else{assert.equal(report.writes.at(-1).group,w.group);report.writes.at(-1).status=w.status;}await checkpoint(`put-${w.status}`);},transport:async(url,init)=>{const response=await fetch(url,init);if(response.status!==422)return response;report.writes.at(-1).validation=await validationFields(response);await checkpoint('validation-422');return {status:422,body:null};}});
    const adapter={read:async(owner,req)=>{assert.equal(owner,initial.owner);assert.deepEqual(req,p.request);await guard();return reader.read(owner,req);},send:async(owner,candidate)=>{assert.equal(owner,initial.owner);return writer(candidate);}};const reopen=()=>m.createBatchExecution(config,adapter);await executePhpCase({engine:reopen(),reopen,owner:initial.owner,preview:p.snapshot,request:p.request,checkpoint,verify,result});const restored=JSON.parse(await bounded(join(config.directory,`batch-${result.undo.operationId}-after-0.json`)));assert.ok(m.sameBatchSnapshot(restored,(await read()).snapshot));result.passed=true;
    await checkpoint('final-readback');await verifyAll();assert.deepEqual(report.writes,[{group:'329',direction:'apply',status:200},{group:'329',direction:'undo',status:200}]);await verify(false);await verifyCreatedDetails(api,priv.fixture);await verifyCreatedDetails(api,f);report.priorEvidencePreserved=true;report.inventoryPreserved=true;report.finalFlagsRestored=true;report.passed=true;await checkpoint('complete');
  }catch{report.passed=false;try{await preserve();report.priorEvidencePreserved=true;}catch{report.priorEvidencePreserved=false;}await checkpoint(`blocked-${report.checkpoint}`);}finally{if(oldBase===undefined)delete process.env.FIREFLY_URL;else process.env.FIREFLY_URL=oldBase;if(compiled)await compiled.close().catch(()=>{});}return report;
}

// Owner-approved bounded native-equivalent safety: targeted new wire contract only.
const minimalName=`${stem}-minimal-wire`;
export const minimalApproval='M3.5D-MINIMAL-323-349-324-350-ONLY';
const minimalIndices=Object.freeze([6,7]);
export function requireMinimalApproval(env,email){assert.equal(env.LEDGERLY_M35_MINIMAL_APPROVAL,minimalApproval,'Exact minimal wire approval required');assert.equal(email,liveEmail);assert.notEqual(env.DEMO,'1');}
export function createMinimalWriter({index,apply,token,guard,checkpoint,transport,derive}){
  assert.ok(minimalIndices.includes(index),'Minimal wire scope');const pair=casePair(index,apply);let cursor=0,wire;
  return createCaseWriter({index,apply,token,checkpoint,guard:async n=>{
    assert.equal(n,cursor);await guard(n);const full=n===0?pair.apply:pair.undo,selected=new Set(full.journalIds);
    const expected={...(full.body.transactions.length>1?{group_title:full.body.group_title}:{}),apply_rules:false,fire_webhooks:false,transactions:full.body.transactions.map(row=>selected.has(row.transaction_journal_id)?{transaction_journal_id:row.transaction_journal_id,reconciled:row.reconciled}:{transaction_journal_id:row.transaction_journal_id})};
    const reduced=await derive(n,structuredClone(full));assert.equal(reduced.status,'candidate');assert.deepEqual(reduced.body,expected,'Unexpected minimal payload');wire=JSON.stringify(expected);
  },transport:async(url,init)=>{assert.equal(url,`${BASE}/api/v1/transactions/${pair.apply.groupId}`);assert.ok(cursor<2&&typeof wire==='string');assert.deepEqual(JSON.parse(init.body),(cursor===0?pair.apply:pair.undo).body);const body=wire;wire=undefined;cursor++;return transport(url,{...init,body});}});
}
export async function runMinimalCompatibility({api,guard,email,token,directory}){
  requireMinimalApproval(process.env,email);await guard();await check(api);
  const {tree,verifyReports}=await import('./reconciliation-batch-browser-readonly.mjs');
  const retained=async()=>({...await preservedHashes(directory),...await tree(directory,n=>n.startsWith('M3.5d-')&&!n.startsWith(minimalName))});
  const hashes=await retained();verifyReports(hashes);assert.equal(hashes['M3.5d-browser-readonly.json'],'3c708b80da8f5b37c1a1ea673874c8afe24dbaf9e0368b1ec421dfb48b4cdd37');
  const load=async n=>JSON.parse(await bounded(join(directory,n)));
  const priv=await load(`${stem}-private-${run}.json`);verifyPrivate(priv,await load(`${stem}.json`));for(const [n,h] of Object.entries(priv.priorHashes))assert.equal(hashes[n],h);
  const remaining=verifyRemainingReport(await bounded(join(directory,`${stem}-remaining.json`))),usd=verifyMixedUsdReport(await bounded(join(directory,`${stem}-mixed-usd.json`))),phpLive=await load(`${phpLiveName}.json`);assert.equal(phpLive.passed,true);assert.equal(phpLive.cases[0].undo.status,'complete');
  const p=await load(`${phpName}-private-${phpRun}.json`);verifyPhpFixtureReport(await bounded(join(directory,`${phpName}.json`)));assert.equal(snapshotHash(p.plan),phpDigest);phpPair(p.plan.groups[0]);
  const roots=[`${out}-stores-${run}`,`${stem}-remaining-stores-${run}`,`${stem}-mixed-usd-stores-${run}`,`${phpLiveName}-stores-${phpRun}`].map(n=>join(directory,n));
  const original=JSON.parse(await bounded(join(roots[0],'inventory-before.json'))),before=JSON.parse(await bounded(join(roots[3],'inventory-before.json')));expectedInventory(original);verifyPhpInventory(original,before,p.fixture);assert.deepEqual(await inventory(api),before);
  const preserve=async()=>assert.deepEqual(await retained(),hashes,'Prior evidence changed');
  const report={kind:'M3.5d targeted minimum wire contract',version:'6.7.8',run,checkpoint:'reserved',cases:[],writes:[],priorEvidencePreserved:false,inventoryPreserved:false,finalFlagsRestored:false,passed:false};const path=join(directory,`${minimalName}.json`);await exclusive(join(directory,`${minimalName}-attempt.json`),{run,approval:minimalApproval,noRetry:true});await exclusive(path,report);const checkpoint=async stage=>{report.checkpoint=stage;await writeFile(path,JSON.stringify(report,null,2)+'\n',{mode:0o600});};const oldBase=process.env.FIREFLY_URL;let compiled;
  try{await checkpoint('compile');compiled=await compile();const m=compiled.modules;process.env.FIREFLY_URL=BASE;await preserve();await verifyCreatedDetails(api,priv.fixture);await verifyCreatedDetails(api,p.fixture);const old=await oldDetails(api);
    const configs=await Promise.all(['317','318'].map(g=>bounded(join(roots[0],g,'private-config.json')).then(JSON.parse)));for(const [j,c] of configs.entries()){assert.equal(c.config.directory,join(roots[0],String(317+j)));assert.match(c.readerSecret,/^[a-f0-9]{64}$/);assert.match(c.owner,/^[a-f0-9]{64}$/);}assert.equal(configs[0].readerSecret,configs[1].readerSecret);assert.equal(configs[0].owner,configs[1].owner);
    const refs=priv.privateCases.map(q=>q.snapshot);refs[0]=JSON.parse(await bounded(join(roots[0],'317',`batch-${restoredOperation}-after-0.json`)));for(const [j,k] of remainingIndices.entries()){const c=remaining.cases[j];refs[k]=JSON.parse(await bounded(join(roots[1],c.groupId,`batch-${c.undo.operationId}-after-0.json`)));}refs[7]=JSON.parse(await bounded(join(roots[2],'324',`batch-${usd.cases[0].undo.operationId}-after-0.json`)));
    const phpRef=JSON.parse(await bounded(join(roots[3],'329',`batch-${phpLive.cases[0].undo.operationId}-after-0.json`)));const readers=priv.privateCases.map(q=>m.createBatchReader({base:BASE,token},configs[0].readerSecret,readTransport(q.case,token))),phpReader=m.createBatchReader({base:BASE,token},configs[0].readerSecret,readTransport(p.fixture.cases[0],token));
    const read=async i=>{await guard();const fresh=await readers[i].collect(priv.privateCases[i].request);assert.equal(fresh.owner,configs[0].owner);return fresh;};
    const verifyAll=async()=>{for(let i=0;i<12;i++)assert.ok(m.sameBatchSnapshot(refs[i],(await read(i)).snapshot),'Retained fixture drift');await guard();const fresh=await phpReader.collect(p.request);assert.equal(fresh.owner,configs[0].owner);assert.ok(m.sameBatchSnapshot(phpRef,fresh.snapshot),'PHP fixture drift');const c=configs[1],e=m.createBatchExecution(c.config,diagnosticAdapter(readers[1],c.owner,priv.privateCases[1].request,guard)),r=await e.recover(c.owner,stoppedOperation);assert.equal(r.progress.status,'blocked');assert.equal(r.lastReservedObservation,'unchanged');assert.equal(r.snapshotMatchesVerifiedPrefix,true);};
    await checkpoint('preflight-all');await verifyAll();for(const i of minimalIndices){const q=priv.privateCases[i],fresh=await read(i);assert.ok(m.sameBatchSnapshot(refs[i],fresh.snapshot));assert.equal(snapshotHash(m.planExpandedStatement(fresh.snapshot,fresh.snapshot,q.request)),approvedRows[i].planDigest);}
    const storeRoot=join(directory,`${minimalName}-stores-${run}`);await mkdir(storeRoot,{mode:0o700});await exclusive(join(storeRoot,'inventory-before.json'),before);
    for(const i of minimalIndices){const q=priv.privateCases[i],row=approvedRows[i],initial=await read(i);assert.ok(m.sameBatchSnapshot(refs[i],initial.snapshot));const plan=m.planExpandedStatement(initial.snapshot,initial.snapshot,q.request);assert.equal(snapshotHash(plan),row.planDigest);const apply=plan.groups[0];casePair(i,apply);
      const config={directory:join(storeRoot,row.groupId),storeId:randomUUID(),secret:randomBytes(32).toString('hex')};await mkdir(config.directory,{mode:0o700});await exclusive(join(config.directory,'private-config.json'),{config,readerSecret:configs[0].readerSecret,owner:initial.owner});await m.provisionBatchStore(config);
      const result={key:row.key,groupId:row.groupId,selectedJournalId:row.journalIds[0],planDigest:row.planDigest,apply:null,undo:null,passed:false};report.cases.push(result);
      const verify=async applied=>{await guard();await preserve();assert.deepEqual(await inventory(api),expectedInventory(before,i,applied));assert.equal(snapshotHash(await oldDetails(api)),snapshotHash(old));};
      const writer=createMinimalWriter({index:i,apply,token,guard:async n=>{requireMinimalApproval(process.env,email);await verify(n===1);await guard();},derive:async(n,reviewed)=>{const op=n===0?result.apply:result.undo;assert.ok(op?.operationId);const reserved=JSON.parse(await bounded(join(config.directory,`batch-${op.operationId}-before-0.json`))),fresh=await read(i);assert.ok(m.sameBatchSnapshot(reserved,fresh.snapshot),'Reserved snapshot drift');if(n===0)assert.ok(m.sameBatchSnapshot(initial.snapshot,fresh.snapshot));else{assert.equal(result.apply.recovery.completeAndCurrent,true);const after=JSON.parse(await bounded(join(config.directory,`batch-${result.apply.operationId}-after-0.json`)));assert.ok(m.sameBatchSnapshot(after,fresh.snapshot));}return m.planMinimalReconciliationWireBody({direction:n===0?'apply':'undo',before:initial.snapshot.groups[0],fresh:fresh.snapshot.groups[0],originalApply:apply,reviewed,originalAssociations:initial.snapshot.associations[0],freshAssociations:fresh.snapshot.associations[0]});},checkpoint:async w=>{if(w.status==='reserved')report.writes.push(w);else{assert.equal(report.writes.at(-1).group,w.group);report.writes.at(-1).status=w.status;}await checkpoint(`${row.key}:put-${w.status}`);},transport:async(url,init)=>{const body=JSON.parse(init.body);report.writes.at(-1).wire={groupKeys:Object.keys(body).sort(),rowKeys:body.transactions.map(t=>Object.keys(t).sort())};await checkpoint(`${row.key}:wire`);const response=await fetch(url,init);if(response.status!==422)return response;report.writes.at(-1).validation=await validationFields(response);await checkpoint(`${row.key}:validation-422`);return {status:422,body:null};}});
      const adapter={read:async(owner,req)=>{assert.equal(owner,initial.owner);assert.deepEqual(req,q.request);await guard();return readers[i].read(owner,req);},send:async(owner,candidate)=>{assert.equal(owner,initial.owner);return writer(candidate);}};const reopen=()=>m.createBatchExecution(config,adapter);await executeCase({engine:reopen(),reopen,owner:initial.owner,preview:initial.snapshot,request:q.request,index:i,checkpoint:s=>checkpoint(`${row.key}:${s}`),verify,result});refs[i]=JSON.parse(await bounded(join(config.directory,`batch-${result.undo.operationId}-after-0.json`)));result.passed=true;
    }
    await checkpoint('final-readback');await verifyAll();assert.deepEqual(report.writes.map(({group,direction,status})=>({group,direction,status})),minimalIndices.flatMap(i=>['apply','undo'].map(direction=>({group:approvedRows[i].groupId,direction,status:200}))));await preserve();assert.deepEqual(await inventory(api),before);await verifyCreatedDetails(api,priv.fixture);await verifyCreatedDetails(api,p.fixture);assert.equal(snapshotHash(await oldDetails(api)),snapshotHash(old));report.priorEvidencePreserved=true;report.inventoryPreserved=true;report.finalFlagsRestored=true;report.passed=true;await checkpoint('complete');
  }catch{report.passed=false;try{await preserve();report.priorEvidencePreserved=true;}catch{report.priorEvidencePreserved=false;}await checkpoint(`blocked-${report.checkpoint}`);}finally{if(oldBase===undefined)delete process.env.FIREFLY_URL;else process.env.FIREFLY_URL=oldBase;if(compiled)await compiled.close().catch(()=>{});}return report;
}
