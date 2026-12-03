// One-time continuation after the reviewed, unchanged pre-write failure.
// No fixture-write transport, no automatic retries, no previous file deletion.
import assert from 'node:assert/strict';
import {open,readFile,readdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {check} from './seed.mjs';
import {applySnapshot,applySession,liveEmail} from './reconciliation-apply-real.mjs';
import {scope,verifyTarget,priorInventoryMatches,safeFailure,trackedGet} from './reconciliation-apply-diagnostic.mjs';
import {retainedEvidence,resumeMarker,resumeReport} from './reconciliation-apply-resume.mjs';
import {diagnoseConfirmation,confirmDiagnosticName} from './reconciliation-confirm-diagnostic.mjs';
import {validateFailedResume} from './reconciliation-confirm-diagnostic-core.mjs';
import {snapshotHash} from './reconciliation-preview-real.mjs';
export const correctedApproval='M3.2-CORRECTED-DISPOSABLE-ONLY';
export const correctedMarker=`M3.2-live-corrected-${scope.run}.json`;
export const correctedReport=`M3.2-real-apply-corrected-${scope.run}.json`;
export const correctedDiagnostic=`M3.2-confirm-corrected-${scope.run}.json`;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const reviewedHashes=Object.freeze({[resumeReport]:'18d6ab4e04772b99fbc690624b20e701c62bdf2736086df6d3359424e05fddcc',[resumeMarker]:'76d6a1d8e73152cd1d09eb13aec4923779572b426bbdc8e1e7892c433f2a0b9a',[confirmDiagnosticName]:'8a5132addf80b62f672b4ec0d455942fd2413b891f2e3cde350a723ac428e57b'});
export function requireCorrectedApproval(env,email){assert.equal(env.LEDGERLY_M32_APPROVAL,correctedApproval,'Explicit corrected disposable approval required');assert.equal(email,liveEmail,'Original synthetic user required');}
export function validateTimestampDiagnosis(d){
 assert.equal(d.kind,'M3.2e GET-only confirmation diagnosis');assert.equal(d.run,scope.run);assert.deepEqual(d.scope,scope);assert.equal(d.resumedHash,reviewedHashes[resumeReport]);assert.equal(d.resumeMarkerHash,reviewedHashes[resumeMarker]);
 assert.equal(d.checkpoint,'complete');assert.equal(d.probe?.checkpoint,'complete');assert.equal(d.probe?.review?.status,'review');assert.equal(d.probe?.readOnly,true);
 const c=d.probe.comparisons;assert.equal(c.statement,true);assert.equal(c.detail,true);assert.equal(c.associations,true);assert.equal(c.endpoints,false);assert.deepEqual(c.endpointFields,['1.attributes.current_balance_date']);
 assert.deepEqual(d.probe.revalidation,{status:'blocked',reason:'stale-detail'});validateReadOnlyEvidence(d);
}
function validateReadOnlyEvidence(d){
 assert.equal(d.targetPreserved,true);assert.equal(d.evidencePreserved,true);assert.equal(d.operationDirectoryEmpty,true);assert.equal(d.writes,0);assert.equal(d.childExit,0);assert.equal(d.relay?.errors,0);assert.equal(d.relay?.blocked,0);assert.ok(d.relay.reads>0);assert.ok(!d.failed&&!d.probe?.failed);assert.ok(d.reads.length>0&&d.reads.every(r=>r.ok===true));
}
export function validateCorrectedProbe(d){
 validateReadOnlyEvidence(d);assert.equal(d.kind,'M3.2e GET-only confirmation diagnosis');assert.deepEqual(d.scope,scope);assert.equal(d.run,scope.run);assert.equal(d.resumedHash,reviewedHashes[resumeReport]);assert.equal(d.resumeMarkerHash,reviewedHashes[resumeMarker]);assert.equal(d.checkpoint,'complete');assert.equal(d.probe.checkpoint,'complete');assert.equal(d.probe.readOnly,true);assert.equal(d.probe.review.status,'review');
 const c=d.probe.comparisons;assert.equal(c.statement,true);assert.equal(c.detail,true);assert.equal(c.associations,true);assert.equal(c.normalizedEndpoints,true);
 assert.equal(c.endpoints,false,'Timestamp drift was not reproduced');assert.ok(c.endpointFields.length>0&&c.endpointFields.every(p=>/^[01]\.attributes\.current_balance_date$/.test(p)),'Unexpected endpoint change');
 assert.deepEqual(d.probe.revalidation,{status:'candidate',reason:null});
}
export async function correctedEvidence(directory){
 await retainedEvidence(directory);const result={};for(const [name,expected] of Object.entries(reviewedHashes)){const bytes=await readFile(join(directory,name));assert.equal(digest(bytes),expected,'Retained evidence digest mismatch');result[name]=JSON.parse(bytes);}
 validateFailedResume(result[resumeReport],scope);validateTimestampDiagnosis(result[confirmDiagnosticName]);return result;
}
export async function reserveCorrected(directory){
 const path=join(directory,correctedMarker),handle=await open(path,'wx',0o600);try{await handle.writeFile(JSON.stringify({kind:'M3.2 corrected single-use continuation; GET-only proof before browser',run:scope.run,reviewedHashes})+'\n');await handle.sync();}finally{await handle.close();}return path;
}
async function absent(path){try{await readFile(path);throw Error('Existing corrected evidence; stop');}catch(e){if(e.code!=='ENOENT')throw e;}}
export async function correctedApplyRun({api,raw,guard,readGuard=guard,email,directory}){
 requireCorrectedApproval(process.env,email);assert.equal(raw,undefined,'No fixture-write transport allowed');await guard();const prior=await correctedEvidence(directory);
 const journalDir=join(directory,`M3.2-operation-${scope.run}`),reportPath=join(directory,correctedReport),diagnosticPath=join(directory,correctedDiagnostic);
 assert.deepEqual(await readdir(journalDir),[],'Operation directory not empty');await absent(reportPath);await absent(diagnosticPath);await reserveCorrected(directory);
 const report={kind:'M3.2e timestamp-corrected disposable guarded browser apply',run:scope.run,version:'6.7.8',scope,originalHash:prior[resumeReport].originalHash,reviewedHashes,setup:[],checkpoint:'corrected-reserved',before:null,after:null,browserPassed:false,reservationVerified:false,originalFixturePreserved:false,evidencePreserved:false,passed:false,readOnlyProof:null,preflightReads:[]};
 const save=()=>writeFile(reportPath,JSON.stringify(report,null,2)+'\n',{mode:0o600});await writeFile(reportPath,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
 const get=trackedGet(api,report.preflightReads);let proofHash=null;
 const verifyRetained=async()=>{report.evidencePreserved=false;await correctedEvidence(directory);if(proofHash)assert.equal(digest(await readFile(diagnosticPath)),proofHash,'Corrected proof changed');report.evidencePreserved=true;};
 try{
  report.checkpoint='corrected-read-only-proof';await save();
  const proof=await diagnoseConfirmation({api,guard,email,directory,corrected:true});
  proofHash=digest(await readFile(diagnosticPath));report.readOnlyProof={hash:proofHash,probe:proof.probe,relay:proof.relay,targetPreserved:proof.targetPreserved,evidencePreserved:proof.evidencePreserved,writes:proof.writes,childExit:proof.childExit};
  validateCorrectedProbe(proof);await save();console.log('PASS: Timestamp drift reproduced; corrected read-only preflight candidate verified');
  report.checkpoint='corrected-before-snapshot';await guard();await check(get);report.originalFixturePreserved=true;await verifyTarget(get);
  report.before=await applySnapshot(get,scope);assert.ok(priorInventoryMatches(report.before.global),'Prior inventory mismatch');assert.deepEqual(report.before,prior[resumeReport].after,'Existing fixture differs from reviewed failed attempt');
  assert.deepEqual(await readdir(journalDir),[],'Operation directory not empty');await verifyRetained();await guard();report.beforeHash=snapshotHash(report.before);report.checkpoint='ready-for-browser';await save();
 }catch(e){report.failure=safeFailure(e);try{await verifyRetained();}catch{}await save();console.log(`Sanitized evidence: ${reportPath}`);throw Error('Corrected M3.2 preflight stopped. Preserve evidence; no retry.');}
 return applySession({api,readGuard,journalDir,report,reportPath,save,verifyRetained,describeFailure:safeFailure});
}
