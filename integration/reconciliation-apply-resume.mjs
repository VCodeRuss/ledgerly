// Explicit one-time continuation of the recorded pre-browser failure. No setup
// POST transport is provided. The original marker/report/diagnostic are immutable.
import assert from 'node:assert/strict';
import {open,readFile,readdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {check} from './seed.mjs';
import {applySnapshot,applySession,liveEmail} from './reconciliation-apply-real.mjs';
import {scope,validatePrior,verifyTarget,priorInventoryMatches,diagnosticName,safeFailure,trackedGet} from './reconciliation-apply-diagnostic.mjs';
import {snapshotHash} from './reconciliation-preview-real.mjs';
export const resumeApproval='M3.2-RESUME-DISPOSABLE-ONLY';
const priorName=`M3.2-real-apply-${scope.run}.json`;
const markerName='M3.2-live-attempt.json';
const operationName=`M3.2-operation-${scope.run}`;
export const resumeMarker=`M3.2-live-resume-${scope.run}.json`;
export const resumeReport=`M3.2-real-apply-resumed-${scope.run}.json`;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const reviewedHashes=Object.freeze({[priorName]:'ce2dfd84a17e7075d50cde7a206fd851359abbabeb5bdcd3ce2d6ff905308913',[markerName]:'e703646de86872e4de72f7bdfe1f55555b4e75ce420c71dd4035570c43393f4a',[diagnosticName]:'0837fb0c5ff9cc8cf954e19bd494b33b278a49381531bd178d5db5dcee72a441'});
export function requireResumeApproval(env,email){assert.equal(env.LEDGERLY_M32_APPROVAL,resumeApproval,'Explicit recorded disposable resume approval required');assert.equal(email,liveEmail,'Original synthetic user required');}
export function validateRecoveryDiagnostic(d){
  assert.equal(d.kind,'M3.2e GET-only failed attempt diagnosis');assert.equal(d.run,scope.run);assert.deepEqual(d.scope,scope);
  assert.equal(d.priorHash,reviewedHashes[priorName]);assert.equal(d.markerHash,reviewedHashes[markerName]);
  assert.equal(d.checkpoint,'original-snapshot-assertions');assert.equal(d.failure?.label,'Ordinary transfer unexpectedly in special list');
  assert.equal(d.originalInventoryMatches,true);assert.equal(d.originalFixturePreserved,true);assert.equal(d.evidencePreserved,true);assert.equal(d.operationDirectoryEmpty,true);
  assert.equal(d.snapshotComplete,false);assert.equal(d.snapshotHash,null);assert.equal(d.writes,0);
  assert.ok(Array.isArray(d.reads)&&d.reads.length>0&&d.reads.every(r=>r.ok===true));
  assert.deepEqual(d.target,[{id:scope.journal,reconciled:false,amount:'60.000000000000'},{id:scope.sibling,reconciled:false,amount:'40.000000000000'}]);
}
export async function retainedEvidence(directory){
  const result={};for(const [name,expected] of Object.entries(reviewedHashes)){const bytes=await readFile(join(directory,name));assert.equal(hash(bytes),expected,'Retained evidence digest mismatch');result[name]=JSON.parse(bytes);}
  return result;
}
export async function reserveResume(directory){
  const path=join(directory,resumeMarker);const handle=await open(path,'wx',0o600);
  try{await handle.writeFile(JSON.stringify({run:scope.run,kind:'M3.2 single-use recorded resume; no fixture creation or automatic retry',reviewedHashes})+'\n');await handle.sync();}finally{await handle.close();}
  return path;
}
export async function resumeApplyRun({api,raw,guard,readGuard=guard,email,directory}){
  requireResumeApproval(process.env,email);assert.equal(raw,undefined,'Resume must not receive fixture-write transport');await guard();
  const journalDir=join(directory,operationName),reportPath=join(directory,resumeReport);
  const prior=await retainedEvidence(directory);
  validatePrior(prior[priorName],prior[markerName],await readdir(journalDir));validateRecoveryDiagnostic(prior[diagnosticName]);
  // Do not allow an existing report even if its marker was manually removed.
  try{await readFile(reportPath);throw Error('Existing resume report; stop');}catch(e){if(e?.code!=='ENOENT')throw e;}
  await reserveResume(directory);
  const report={kind:'M3.2e resumed disposable guarded browser apply',run:scope.run,version:'6.7.8',scope,originalHash:prior[priorName].originalHash,reviewedHashes,setup:[],checkpoint:'resume-reserved',before:null,after:null,browserPassed:false,reservationVerified:false,originalFixturePreserved:false,evidencePreserved:false,passed:false,preflightReads:[]};
  const save=()=>writeFile(reportPath,JSON.stringify(report,null,2)+'\n',{mode:0o600});
  const verifyRetained=async()=>{report.evidencePreserved=false;await retainedEvidence(directory);report.evidencePreserved=true;};
  const get=trackedGet(api,report.preflightReads);
  await writeFile(reportPath,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
  try{
    report.checkpoint='resume-target';await guard();await check(get);report.originalFixturePreserved=true;await verifyTarget(get);
    report.checkpoint='resume-before-snapshot';report.before=await applySnapshot(get,scope);
    assert.ok(priorInventoryMatches(report.before.global),'Prior inventory mismatch');
    assert.deepEqual(report.before.target.attributes.transactions.map(j=>[j.transaction_journal_id,j.reconciled]),[[scope.journal,false],[scope.sibling,false]]);
    // No reservation may exist until the app submits its confirmed operation.
    assert.deepEqual(await readdir(journalDir),[],'Operation directory not empty');
    await verifyRetained();await guard();report.beforeHash=snapshotHash(report.before);report.checkpoint='ready-for-browser';await save();
  }catch(e){report.failure=safeFailure(e);try{await verifyRetained();}catch{}await save();console.log(`Sanitized evidence: ${reportPath}`);throw Error('M3.2 resumed preflight stopped. Preserve report and reservation; no retry.');}
  // The final snapshot is independently read directly from Firefly, not from
  // the browser response. Do not overwrite the previous failed report.
  return applySession({api,readGuard,journalDir,report,reportPath,save,verifyRetained,describeFailure:safeFailure});
}
