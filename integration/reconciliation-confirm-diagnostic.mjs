import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,readdir,writeFile,mkdtemp,rm,access} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {scope,verifyTarget,trackedGet} from './reconciliation-apply-diagnostic.mjs';
import {retainedEvidence,resumeMarker,resumeReport} from './reconciliation-apply-resume.mjs';
import {liveEmail} from './reconciliation-apply-real.mjs';
import {startPreviewRelay} from './reconciliation-preview-real.mjs';
import {validateFailedResume} from './reconciliation-confirm-diagnostic-core.mjs';
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const expected='18d6ab4e04772b99fbc690624b20e701c62bdf2736086df6d3359424e05fddcc';
export const confirmDiagnosticName=`M3.2-confirm-diagnostic-${scope.run}.json`;
export async function diagnoseConfirmation({api,guard,email,directory,corrected=false}){
 assert.equal(email,liveEmail);await guard();await retainedEvidence(directory);
 const prior=await readFile(join(directory,resumeReport));assert.equal(digest(prior),expected,'Resume report digest mismatch');validateFailedResume(JSON.parse(prior),scope);
 const marker=await readFile(join(directory,resumeMarker));const m=JSON.parse(marker);assert.equal(m.run,scope.run);assert.equal(m.kind,'M3.2 single-use recorded resume; no fixture creation or automatic retry');
 const operation=join(directory,`M3.2-operation-${scope.run}`);assert.deepEqual(await readdir(operation),[]);
 const file=join(directory,corrected?`M3.2-confirm-corrected-${scope.run}.json`:confirmDiagnosticName);try{await access(file);throw Error('Diagnostic evidence already exists');}catch(e){if(e.code!=='ENOENT')throw e;}
 const cli=join(root,'node_modules','vitest','vitest.mjs');await access(cli);
 const report={kind:'M3.2e GET-only confirmation diagnosis',run:scope.run,scope,resumedHash:expected,resumeMarkerHash:digest(marker),checkpoint:'verify-target',reads:[],probe:null,relay:null,operationDirectoryEmpty:false,evidencePreserved:false,targetPreserved:false,writes:0};
 const get=trackedGet(api,report.reads);let relay,temp;
 try{
  const before=await verifyTarget(get);report.checkpoint='read-only-preflight';
  relay=await startPreviewRelay(get);temp=await mkdtemp(join(tmpdir(),'ledgerly-confirm-diagnostic-'));const out=join(temp,'probe.json');
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|USERPROFILE|APPDATA|LOCALAPPDATA|HOMEDRIVE|HOMEPATH|HOME|LANG|LC_ALL|NUMBER_OF_PROCESSORS|OS)$/i.test(k)));
  Object.assign(env,{M32_DIAG_BASE:`${relay.url}/api`,M32_DIAG_RELAY_KEY:relay.credential,M32_DIAG_OUT:out,M32_DIAG_CORRECTED:corrected?'1':'0',NEXT_TELEMETRY_DISABLED:'1'});
  const code=await new Promise(resolve=>{const child=spawn(process.execPath,[cli,'run','--config','integration/reconciliation-confirm-diagnostic.config.mjs','--maxWorkers=1'],{cwd:root,env,stdio:'ignore',windowsHide:true});const timer=setTimeout(()=>child.kill(),300000);child.once('error',()=>{clearTimeout(timer);resolve(1);});child.once('close',c=>{clearTimeout(timer);resolve(c??1);});});
  report.childExit=code;report.relay={...relay.stats};
  try{report.probe=JSON.parse(await readFile(out,'utf8'));}catch{report.probe=null;}
  report.checkpoint='verify-preservation';await guard();const after=await verifyTarget(get);report.targetPreserved=JSON.stringify(before)===JSON.stringify(after);
  report.checkpoint='complete';
 }catch{report.failed=true;}
 finally{
  if(relay){report.relay={...relay.stats};await relay.close();}
  if(temp)await rm(temp,{recursive:true,force:true});
  try{await retainedEvidence(directory);report.evidencePreserved=prior.equals(await readFile(join(directory,resumeReport)))&&marker.equals(await readFile(join(directory,resumeMarker)));report.operationDirectoryEmpty=(await readdir(operation)).length===0;}catch{report.failed=true;}
  await writeFile(file,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
 }
 return report;
}
