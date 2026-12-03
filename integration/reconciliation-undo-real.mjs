// Single-use owner-authorized disposable round trip. Never modifies M3.2 evidence.
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {open,readFile,readdir,mkdir,writeFile,lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {check} from './seed.mjs';
import {liveEmail,inventory,createApplyFixture,checkSetup,applySnapshot,verifyApplied} from './reconciliation-apply-real.mjs';
import {correctedEvidence,correctedReport} from './reconciliation-apply-corrected.mjs';
import {fullSplit} from './reconciliation-native-split.mjs';
export const undoApproval='M3.3B-FRESH-DISPOSABLE-ONLY';
export const undoMarker='M3.3b-live-attempt.json';
export const undoReport='M3.3b-real-undo.json';
const digest=b=>createHash('sha256').update(b).digest('hex');
export function requireUndoApproval(env,email){assert.equal(env.LEDGERLY_M33_APPROVAL,undoApproval,'Explicit M3.3b approval required');assert.equal(email,liveEmail,'Original synthetic user required');}
async function priorEvidence(directory){
  await correctedEvidence(directory);
  const bytes=await readFile(join(directory,correctedReport));
  assert.equal(digest(bytes),'d1f0ad9a51c24e422207dda251429841d15abf167a018713bb0baa2c54db79d5','Accepted M3.2 report mismatch');
  const report=JSON.parse(bytes);assert.equal(report.passed,true);assert.equal(report.reservationVerified,true);
  const hashes={};
  async function collect(relative){const path=join(directory,relative),info=await lstat(path);assert.ok(!info.isSymbolicLink(),'Unexpected evidence link');if(info.isDirectory()){for(const name of (await readdir(path)).sort())await collect(`${relative}/${name}`);}else{assert.ok(info.isFile());hashes[relative]=digest(await readFile(path));}}
  for(const name of (await readdir(directory)).filter(n=>n.startsWith('M3.2-')).sort())await collect(name);
  assert.ok(hashes['M3.2-operation-b00d461d3b82/flag-313.json'],'Missing retained M3.2 reservation');
  return {hashes,report};
}
export async function reserveUndoAttempt(directory,run){
  assert.match(run,/^[a-f0-9]{12}$/);const handle=await open(join(directory,undoMarker),'wx',0o600);
  try{await handle.writeFile(JSON.stringify({run,kind:'M3.3b fresh single-use fixture; do not retry'})+'\n');await handle.sync();}finally{await handle.close();}
}
export function verifyReversed(before,applied,after,scope){
  verifyApplied(before,applied,scope);
  assert.equal(typeof after.updatedAt,'string');assert.ok(Number.isFinite(Date.parse(after.updatedAt)));
  assert.deepEqual(after,{...before,updatedAt:after.updatedAt},'Undo changed more than the selected flag');
  verifyApplied(after,applied,scope);
}
export function verifiedApplyRecord(bytes,scope,directory,secret,token){
  const saved=JSON.parse(bytes);const binding=createHmac('sha256',Buffer.from(secret,'hex')).update(JSON.stringify(['http://localhost:18080',token,scope.account,scope.group,scope.journal,scope.prefix,directory])).digest('hex');
  assert.equal(saved.binding,binding,'Apply record ownership mismatch');
  const r=saved.record;assert.equal(r.review.request.accountId,scope.account);assert.deepEqual(r.review.request.selectedJournalIds,[scope.journal]);assert.equal(r.review.detail.id,scope.group);assert.equal(r.review.detail.attributes.user,scope.user);
  assert.equal(r.candidate.groupId,scope.group);assert.equal(r.candidate.journalId,scope.journal);
  assert.deepEqual(r.candidate.body.transactions.map(j=>[j.transaction_journal_id,j.reconciled]),[[scope.journal,true],[scope.sibling,false]]);
  return {binding,record:r,digest:digest(bytes)};
}
export function verifyUndoRecord(bytes,apply,scope,secret){
  const saved=JSON.parse(bytes),plan=saved.plan;
  const signature=createHmac('sha256',Buffer.from(secret,'hex')).update(JSON.stringify(['undo-v1',apply.binding,apply.digest,plan])).digest('hex');
  assert.equal(saved.signature,signature,'Undo reservation signature mismatch');
  assert.equal(plan.status,'candidate');assert.equal(plan.candidate.groupId,scope.group);assert.equal(plan.candidate.journalId,scope.journal);
  const expected=structuredClone(apply.record.candidate);expected.body.transactions=expected.body.transactions.map(j=>({...j,reconciled:false}));assert.deepEqual(plan.candidate,expected,'Undo body differs from approved reverse transition');
}
export async function beginUndoRun({api,raw,guard,readGuard,email,run,directory,secret,token}){
  requireUndoApproval(process.env,email);await guard();await check(api);
  const prior=await priorEvidence(directory);
  async function retained(){const current=await priorEvidence(directory);assert.deepEqual(current.hashes,prior.hashes,'M3.2 evidence changed');const old=(await api('transactions/313')).data;assert.deepEqual(fullSplit(old,true),prior.report.after.target,'Accepted M3.2 group changed');}
  await retained();const original=await inventory(api);await reserveUndoAttempt(directory,run);
  const journalDir=join(directory,`M3.3b-operation-${run}`),reportPath=join(directory,undoReport);
  const report={kind:'M3.3b disposable apply and recorded undo',run,version:'6.7.8',scope:null,setup:[],checkpoint:'reserved',before:null,applied:null,after:null,applyBrowserPassed:false,undoBrowserPassed:false,applyRecordVerified:false,undoRecordVerified:false,originalFixturePreserved:false,priorEvidencePreserved:false,passed:false};
  const save=()=>writeFile(reportPath,JSON.stringify(report,null,2)+'\n',{mode:0o600});
  await writeFile(reportPath,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
  let approved;
  async function finish(browserPassed){
    report.undoBrowserPassed=browserPassed;
    let safeRead=false;
    try{await readGuard();safeRead=true;await check(api);report.originalFixturePreserved=true;}catch{report.originalFixturePreserved=false;}
    try{assert.ok(safeRead);await retained();report.priorEvidencePreserved=true;}catch{report.priorEvidencePreserved=false;}
    try{
      if(safeRead&&report.scope)report.after=await applySnapshot(api,report.scope);
      if(browserPassed){assert.ok(approved);verifyReversed(report.before,report.applied,report.after,report.scope);
        const file=join(journalDir,`flag-${report.scope.group}.json`);assert.equal(digest(await readFile(file)),approved.digest,'Original apply record changed');
        verifyUndoRecord(await readFile(join(journalDir,`undo-${report.scope.group}.json`)),approved,report.scope,secret);report.undoRecordVerified=true;
        assert.ok(report.originalFixturePreserved&&report.priorEvidencePreserved);report.passed=true;report.checkpoint='passed';}
    }catch{report.passed=false;}
    await save();console.log(`Sanitized evidence: ${reportPath}`);
    assert.ok(report.passed,'M3.3b incomplete. Preserve all evidence; do not retry.');
  }
  try{
    await mkdir(journalDir);report.checkpoint='fixture-creation';await save();
    let setupCalls=0;
    const setup=async(path,method,body)=>{assert.equal(method,'POST');assert.equal(path,setupCalls<2?'accounts':'transactions');assert.ok(setupCalls<3);setupCalls++;await guard();return raw(path,method,body);};
    report.scope=await createApplyFixture({api,raw:setup,guard,run,original,report});assert.equal(setupCalls,3);
    report.checkpoint='before-snapshot';report.before=await applySnapshot(api,report.scope);checkSetup(original,report.before.global,report.scope);await retained();
    report.checkpoint='ready-for-apply';await save();
  }catch{await finish(false);}
  return {scope:report.scope,journalDir,async approveUndo(){
    report.applyBrowserPassed=true;report.checkpoint='verify-apply';await save();await guard();await check(api);await retained();
    report.applied=await applySnapshot(api,report.scope);verifyApplied(report.before,report.applied,report.scope);
    const file=join(journalDir,`flag-${report.scope.group}.json`);assert.deepEqual(await readdir(journalDir),[`flag-${report.scope.group}.json`]);
    approved=verifiedApplyRecord(await readFile(file),report.scope,journalDir,secret,token);report.applyRecordVerified=true;report.checkpoint='ready-for-undo';await save();
    return approved.digest;
  },finish};
}
