import { spawnSync } from 'node:child_process';
import { randomBytes, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { loadChromium, openNativeBrowser } from './reconciliation-browser.mjs';
import { probeNativeReconciliation, groupView } from './reconciliation-contract.mjs';
import { prepareCorrectionFixture, probeRestCorrection } from './reconciliation-rest-correction.mjs';
import { probeRestSplit } from './reconciliation-rest-split.mjs';
import { probeNativeSplit, assertSplitGeometry } from './reconciliation-native-split.mjs';
import { probeReconciliationFlags } from './reconciliation-flags.mjs';
import { diagnoseInterruptedFlag, readInterruptedEvidence, readOnlyRecoveryTransport, originalReport, attemptMarker, recoveryReport } from './reconciliation-flag-recovery.mjs';
import { reviewedClosureEvidence, closureTransport, probeFlagClosure, closureReport } from './reconciliation-flag-closure.mjs';
import { reviewedUnsetEvidence, guardedUnsetTransport, probeFlagUnset, unsetReport, unsetMarker } from './reconciliation-flag-unset.mjs';
import { discoverReconciliation } from './reconciliation-discovery.mjs';
import { BASE, PORT, apiClient, verifyIdentity, seed, check } from './seed.mjs';
import { probeAssetContract } from './asset-contract.mjs';
import { probeLiabilityContract } from './liability-contract.mjs';
import { probeAudit, rawAuditClient } from './audit-contract.mjs';
import { probeTransactionReferences } from './transaction-references-contract.mjs';
import { probeBulkTransactions } from './bulk-transactions-contract.mjs';
import { probeTransactionSearch } from './transaction-search-contract.mjs';
import { probeTransactionLinks } from './transaction-links-contract.mjs';
import { probeForeignAmounts } from './foreign-amounts-contract.mjs';
import { probeEditPreservation } from './edit-preservation-contract.mjs';
import { probeStatusOrder } from './status-order-contract.mjs';
import {runBatchApplyUndo,requireBatchApproval} from './reconciliation-batch-apply-undo.mjs';
import {runCompatibilityLive,requireCompatibilityLiveApproval,diagnoseCompatibilityFailure,runRemainingCompatibility,requireRemainingApproval,runMixedCompatibility,requireMixedApproval,runPhpMixedFixture,requirePhpFixtureApproval,runPhpMixedLive,requirePhpLiveApproval,runMinimalCompatibility,requireMinimalApproval} from './reconciliation-batch-compatibility-live.mjs';
import {runCompatibilityFixture,requireCompatibilityApproval} from './reconciliation-batch-compatibility.mjs';
import {runBatchFixture,requireFixtureApproval} from './reconciliation-batch-fixture.mjs';
import {runBatchReadProbe} from './reconciliation-batch-read-live.mjs';
import {runFinalFixture,runFinalSafety,requireFinalFixtureApproval,requireFinalLiveApproval} from './reconciliation-batch-final-safety.mjs';
import {requireProductionBrowserApproval} from './reconciliation-batch-browser-production.mjs';
import {requireUndoApproval} from './reconciliation-undo-real.mjs';
import {requireLiveApproval} from './reconciliation-apply-real.mjs';
import {requireResumeApproval} from './reconciliation-apply-resume.mjs';
import {requireCorrectedApproval} from './reconciliation-apply-corrected.mjs';
import {diagnoseConfirmation, confirmDiagnosticName} from './reconciliation-confirm-diagnostic.mjs';
import {diagnoseApply, diagnosticName} from './reconciliation-apply-diagnostic.mjs';
import { runAccountBrowser, verifyBrowserFixture, verifyCounterpartyFixture } from './browser-accounts.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const compose=join(here,'compose.yaml');
const local=join(here,'.local');
const statePath=join(local,'run.json');
const emptyEnv=join(local,'empty.env');
const label='io.ledgerly.parity.run';
const command=process.argv[2];
const dateProbe=command==='browser-accounts'&&process.argv.length===4&&process.argv[3]==='--date-probe';
const expectedComposeHash='f7425e8379524b1d296bc89f31e97d99b0ed6898808c2dd1ca124ba84a3ea1ed';
const env={...process.env};
for(const key of Object.keys(env)) if(/^(COMPOSE_|PARITY_|DOCKER_HOST$|DOCKER_CONTEXT$)/i.test(key)) delete env[key];
const hex=(n)=>randomBytes(n).toString('hex');
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
function run(args, {show=false, allowFailure=false}={}) {
  const result=spawnSync('docker',args,{env,encoding:'utf8',stdio:show?['ignore','inherit','inherit']:['ignore','pipe','pipe'],maxBuffer:4*1024*1024});
  if(result.error) throw new Error(`Docker unavailable: ${result.error.code??'spawn failure'}`);
  if(result.status!==0&&!allowFailure) throw new Error(`Docker command failed (${args.includes('compose')?'compose':args[0]}). Check Docker Desktop and the messages above.`);
  return result;
}
function localContext() {
  const context=run(['context','show']).stdout.trim();
  if(!context) throw new Error('No Docker context');
  const info=JSON.parse(run(['context','inspect',context]).stdout)[0];
  const host=info?.Endpoints?.docker?.Host??'';
  if(!/^(npipe:\/\/|unix:\/\/)/i.test(host)) throw new Error('Refusing a non-local Docker context');
  run(['--context',context,'info','--format','{{.ServerVersion}}']);
  return {context,host};
}
function validate(s) {
  if(!s || !/^[a-f0-9]{16}$/.test(s.id)||s.project!==`ledgerly-parity-test-${s.id}`||s.email!==`parity-${s.id}@example.com`||typeof s.context!=='string'||typeof s.host!=='string'||!/^base64:[A-Za-z0-9+/]{43}=$/.test(s.appKey)||!/^[a-f0-9]{48}$/.test(s.dbPassword)||!/^[a-f0-9]{48}$/.test(s.rootPassword)||!['new','seeding','seeded'].includes(s.phase)) throw new Error('Invalid test run state; refusing Docker changes');
  return s;
}
function save(s) {writeFileSync(statePath,JSON.stringify(validate(s),null,2)+'\n',{mode:0o600});}
function load() {return existsSync(statePath)?validate(JSON.parse(readFileSync(statePath,'utf8'))):null;}
function dock(s,args,opts) {return run(['--context',s.context,...args],opts);}
function dockerCompose(s,args,show=true) {
  const old={...env};
  Object.assign(env,{PARITY_RUN:s.id,PARITY_APP_KEY:s.appKey,PARITY_DB_PASSWORD:s.dbPassword,PARITY_ROOT_PASSWORD:s.rootPassword});
  try{return dock(s,['compose','--project-directory',here,'--env-file',emptyEnv,'-p',s.project,'-f',compose,...args],{show});}
  finally {for(const k of Object.keys(env))delete env[k];Object.assign(env,old);}
}
const lines=(s)=>s.trim().split(/\r?\n/).filter(Boolean);
function inspect(s,kind,id) {return JSON.parse(dock(s,[kind,'inspect',id]).stdout)[0];}
function ensureOwned(s) {
  const projectLabel=`com.docker.compose.project=${s.project}`;
  const ids=lines(dock(s,['ps','-aq','--filter',`label=${projectLabel}`]).stdout);
  for(const id of ids) {
    const c=inspect(s,'container',id); const l=c.Config.Labels??{};
    if(l[label]!==s.id||l['com.docker.compose.project']!==s.project||!['db','firefly'].includes(l['com.docker.compose.service']))throw new Error('Unexpected container in test project; refusing operation');
    // Reject unexpected mount targets or any bind/external volume.
    const allowed=l['com.docker.compose.service']==='db'?[`${s.project}_db_data`]:[`${s.project}_uploads`];
    if((c.Mounts??[]).some(m=>m.Type!=='volume'||!allowed.includes(m.Name)))throw new Error('Unexpected mount on test container; refusing operation');
  }
  // Check both expected names and project-labeled resources, including unlabeled collisions.
  const volumes=lines(dock(s,['volume','ls','-q']).stdout);
  const taggedVolumes=lines(dock(s,['volume','ls','-q','--filter',`label=${projectLabel}`]).stdout);
  const expectedVolumes=[`${s.project}_db_data`,`${s.project}_uploads`];
  for(const v of new Set([...volumes.filter(x=>expectedVolumes.includes(x)),...taggedVolumes])) {
    const l=inspect(s,'volume',v).Labels??{};
    if(!expectedVolumes.includes(v)||l[label]!==s.id||l['com.docker.compose.project']!==s.project)throw new Error('Unexpected volume ownership; refusing operation');
  }
  const networks=lines(dock(s,['network','ls','--format','{{.Name}}']).stdout);
  const taggedNetworks=lines(dock(s,['network','ls','--filter',`label=${projectLabel}`,'--format','{{.Name}}']).stdout);
  const expectedNetwork=`${s.project}_default`;
  for(const n of new Set([...networks.filter(x=>x===expectedNetwork),...taggedNetworks])) {
    const obj=inspect(s,'network',n); const l=obj.Labels??{};
    if(n!==expectedNetwork||l[label]!==s.id||l['com.docker.compose.project']!==s.project)throw new Error('Unexpected network ownership; refusing operation');
    for(const id of Object.keys(obj.Containers??{})) if(!ids.some(short=>id.startsWith(short))) throw new Error('Unexpected container attached to test network; refusing operation');
  }
  return ids;
}
function ensureBackend(s) {
  const ids=ensureOwned(s);
  const ff=ids.map(id=>inspect(s,'container',id)).filter(c=>c.Config.Labels['com.docker.compose.service']==='firefly');
  if(ff.length!==1||!ff[0].State.Running||ff[0].Config.Image!=='fireflyiii/core:version-6.7.8')throw new Error('Expected one running pinned test Firefly container');
  const ports=ff[0].NetworkSettings.Ports?.['8080/tcp'];
  if(ports?.length!==1||ports[0].HostIp!=='127.0.0.1'||ports[0].HostPort!==String(PORT))throw new Error('Unexpected test Firefly port binding');
}
function ready() {return new Promise(resolve=>{
  const req=http.get({hostname:'127.0.0.1',port:PORT,path:'/',agent:new http.Agent()},r=>{r.resume();resolve(r.statusCode>=200&&r.statusCode<400);});
  req.setTimeout(3000,()=>req.destroy());req.on('error',()=>resolve(false));
});}
async function waitReady(s){for(let i=0;i<150;i++){if(await ready()){ensureBackend(s);return;}await sleep(2000);}throw new Error('Firefly not ready; check only the test project in Docker Desktop and rerun up');}
function tokenPrompt() {
  if(!process.stdin.isTTY||!process.stdout.isTTY)throw new Error('Use an interactive PowerShell terminal for the local token prompt');
  return new Promise((resolve,reject)=>{
    let value='';const input=process.stdin;const wasRaw=input.isRaw;
    process.stdout.write('Paste the DISPOSABLE token here (hidden), then Enter: ');
    function finish(error){input.off('data',onData);input.setRawMode(Boolean(wasRaw));input.pause();process.stdout.write('\n');if(error)reject(error);else resolve(value.trim());}
    function onData(buffer){const text=buffer.toString('utf8').replace(/\x1b\[(200|201)~/g,'');for(const ch of text){if(ch==='\x03'||ch==='\x1b'){finish(new Error('Cancelled'));return;}if(ch==='\r'||ch==='\n'){finish();return;}if(ch==='\x7f'||ch==='\b'){value=value.slice(0,-1);continue;}if(/[A-Za-z0-9._~+\/-]/.test(ch)){value+=ch;if(value.length>16000){finish(new Error('Token too long'));return;}}else if(ch!=='='){finish(new Error('Unexpected token character'));return;}else value+=ch;}}
    input.setRawMode(true);input.on('data',onData);input.resume();
  });
}
// Password stays in this process only; no shell argument, env var, file or output.
function nativePasswordPrompt(){
  if(!process.stdin.isTTY||!process.stdout.isTTY)throw new Error('Interactive PowerShell required');
  return new Promise((resolve,reject)=>{
    const input=process.stdin,wasRaw=input.isRaw;let value='';
    process.stdout.write('Enter the DISPOSABLE Firefly login password (hidden), then Enter: ');
    function finish(error){input.off('data',onData);input.setRawMode(Boolean(wasRaw));input.pause();process.stdout.write('\n');if(error)reject(error);else resolve(value);value='';}
    function onData(buffer){for(const ch of buffer.toString('utf8').replace(/\x1b\[(200|201)~/g,'')){
      if(ch==='\x03'||ch==='\x1b'){finish(new Error('Cancelled'));return;}
      if(ch==='\r'||ch==='\n'){finish();return;}
      if(ch==='\x7f'||ch==='\b'){value=Array.from(value).slice(0,-1).join('');continue;}
      if(/\p{Cc}/u.test(ch)||value.length>=4096){finish(new Error('Unsupported password input'));return;}value+=ch;
    }}
    input.setRawMode(true);input.on('data',onData);input.resume();
  });
}
async function main(){
  if(command==='reconciliation-batch-final-safety-fixture')requireFinalFixtureApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='reconciliation-batch-final-safety-live')requireFinalLiveApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='reconciliation-batch-apply-undo')requireBatchApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='reconciliation-batch-compatibility-minimal-wire')requireMinimalApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='reconciliation-batch-compatibility-mixed-php-live')requirePhpLiveApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='reconciliation-batch-compatibility-mixed-php-fixture')requirePhpFixtureApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='reconciliation-batch-compatibility-mixed-usd')requireMixedApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='reconciliation-batch-compatibility-remaining')requireRemainingApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='reconciliation-batch-compatibility-live')requireCompatibilityLiveApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='reconciliation-batch-compatibility')requireCompatibilityApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='reconciliation-batch-fixture')requireFixtureApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='browser-reconciliation-batch-production')requireProductionBrowserApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='browser-reconciliation-undo')requireUndoApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='browser-reconciliation-apply-corrected')requireCorrectedApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='browser-reconciliation-apply-resume')requireResumeApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(command==='browser-reconciliation-apply')requireLiveApproval(process.env,'parity-b72db7be9a051345@example.com');
  if(!['up','check','retry','asset-fields','liability-fields','status-order','reconciliation-batch-final-safety-fixture','reconciliation-batch-final-safety-live','reconciliation-batch-compatibility-minimal-wire','reconciliation-batch-compatibility-mixed-php-live','reconciliation-batch-compatibility-mixed-php-fixture','reconciliation-batch-compatibility-mixed-usd','reconciliation-batch-compatibility-remaining','reconciliation-batch-compatibility-diagnostic','reconciliation-batch-compatibility-live','reconciliation-batch-compatibility','reconciliation-batch-apply-undo','reconciliation-batch-fixture','reconciliation-batch-read','reconciliation-confirm-diagnostic','reconciliation-apply-diagnostic','browser-reconciliation-apply-corrected','browser-reconciliation-apply-resume','browser-reconciliation-apply','browser-reconciliation-undo','browser-reconciliation-batch-production','browser-reconciliation-batch-readonly','browser-reconciliation-preview','browser-accounts','browser-readback','audit-contract','balance-definitions','transaction-references','foreign-amounts','transaction-links','transaction-search','bulk-transactions','reconciliation-native','reconciliation-native-exact','reconciliation-native-excess','reconciliation-native-split','reconciliation-native-usd','reconciliation-rest-correction','reconciliation-rest-correction-negative','reconciliation-rest-split','reconciliation-flag-safety','reconciliation-flag-interruption','reconciliation-discovery','reconciliation-flags','reconciliation-flag-recovery','reconciliation-flag-unset','reconciliation-flag-closure','edit-preservation','down'].includes(command)||(command==='browser-readback'?process.argv.length!==4||!/^[a-f0-9]{12}$/.test(process.argv[3]):!dateProbe&&process.argv.length!==3)){console.log('Usage: node integration/harness.mjs up | check | retry | asset-fields | liability-fields | status-order | browser-accounts [--date-probe] | browser-reconciliation-batch-production | browser-reconciliation-batch-readonly | browser-reconciliation-preview | reconciliation-batch-compatibility-mixed-php-live | reconciliation-batch-compatibility-mixed-php-fixture | reconciliation-batch-compatibility-mixed-usd | reconciliation-batch-compatibility-remaining | reconciliation-batch-compatibility-diagnostic | reconciliation-batch-compatibility-live | reconciliation-batch-compatibility | reconciliation-batch-apply-undo | reconciliation-batch-fixture | reconciliation-batch-read | reconciliation-confirm-diagnostic | reconciliation-apply-diagnostic | browser-reconciliation-apply | browser-reconciliation-apply-resume | browser-reconciliation-apply-corrected | browser-reconciliation-undo | browser-readback <run-id> | audit-contract | balance-definitions | transaction-references | foreign-amounts | transaction-links | transaction-search | bulk-transactions | reconciliation-native | reconciliation-native-exact | reconciliation-native-excess | reconciliation-native-split | reconciliation-native-usd | reconciliation-rest-correction | reconciliation-rest-correction-negative | reconciliation-rest-split | reconciliation-flag-safety | reconciliation-flag-interruption | reconciliation-discovery | reconciliation-flags | reconciliation-flag-recovery | reconciliation-flag-unset | reconciliation-flag-closure | edit-preservation | down');process.exitCode=2;return;}
  if(createHash('sha256').update(readFileSync(compose,'utf8').replace(/\r\n/g,'\n')).digest('hex')!==expectedComposeHash)throw new Error('Harness Compose file changed; refusing to run');
  let s=load();
  if(!s&&command==='down'){console.log('No recorded test run; nothing removed.');return;}
  if(!s&&['check','retry','asset-fields','liability-fields','status-order','reconciliation-batch-final-safety-fixture','reconciliation-batch-final-safety-live','reconciliation-batch-compatibility-minimal-wire','reconciliation-batch-compatibility-mixed-php-live','reconciliation-batch-compatibility-mixed-php-fixture','reconciliation-batch-compatibility-mixed-usd','reconciliation-batch-compatibility-remaining','reconciliation-batch-compatibility-diagnostic','reconciliation-batch-compatibility-live','reconciliation-batch-compatibility','reconciliation-batch-apply-undo','reconciliation-batch-fixture','reconciliation-batch-read','reconciliation-confirm-diagnostic','reconciliation-apply-diagnostic','browser-reconciliation-apply-corrected','browser-reconciliation-apply-resume','browser-reconciliation-apply','browser-reconciliation-undo','browser-reconciliation-batch-production','browser-reconciliation-batch-readonly','browser-reconciliation-preview','browser-accounts','browser-readback','audit-contract','balance-definitions','transaction-references','foreign-amounts','transaction-links','transaction-search','bulk-transactions','reconciliation-native','reconciliation-native-exact','reconciliation-native-excess','reconciliation-native-split','reconciliation-native-usd','reconciliation-rest-correction','reconciliation-rest-correction-negative','reconciliation-rest-split','reconciliation-flag-safety','reconciliation-flag-interruption','reconciliation-discovery','reconciliation-flags','reconciliation-flag-recovery','reconciliation-flag-unset','reconciliation-flag-closure','edit-preservation'].includes(command))throw new Error('No test run; start with up');
  if(['reconciliation-batch-final-safety-fixture','reconciliation-batch-final-safety-live','reconciliation-batch-compatibility-minimal-wire','reconciliation-batch-compatibility-mixed-php-live','reconciliation-batch-compatibility-mixed-php-fixture','reconciliation-batch-compatibility-mixed-usd','reconciliation-batch-compatibility-remaining','reconciliation-batch-compatibility-diagnostic','reconciliation-batch-compatibility-live','reconciliation-batch-compatibility','reconciliation-batch-apply-undo','reconciliation-batch-fixture','reconciliation-batch-read','reconciliation-confirm-diagnostic','reconciliation-apply-diagnostic','browser-reconciliation-apply-corrected','browser-reconciliation-apply-resume','browser-reconciliation-apply','browser-reconciliation-undo','browser-reconciliation-batch-production','browser-reconciliation-batch-readonly','browser-reconciliation-preview','reconciliation-flags','reconciliation-flag-recovery','reconciliation-flag-unset','reconciliation-flag-closure','reconciliation-native-exact','reconciliation-native-excess','reconciliation-native-split','reconciliation-native-usd','reconciliation-rest-correction','reconciliation-rest-correction-negative','reconciliation-rest-split','reconciliation-flag-safety','reconciliation-flag-interruption'].includes(command)&&s?.id!=='b72db7be9a051345')throw new Error('Flag probe requires the original recorded disposable project');
  const context=localContext();
  if(s&&(s.context!==context.context||s.host!==context.host))throw new Error('Docker context changed; refusing operation');
  if(!s){const id=hex(8);s={id,project:`ledgerly-parity-test-${id}`,email:`parity-${id}@example.com`,...context,appKey:'base64:'+randomBytes(32).toString('base64'),dbPassword:hex(24),rootPassword:hex(24),phase:'new'};mkdirSync(local,{recursive:true});writeFileSync(emptyEnv,'',{mode:0o600});save(s);}
  if(!existsSync(emptyEnv)||readFileSync(emptyEnv,'utf8')!=='')throw new Error('Missing or modified test env placeholder; refusing operation');
  ensureOwned(s);
  console.log(`Disposable project: ${s.project}`);
  if(command==='down'){
    dockerCompose(s,['down','--volumes']);
    if(ensureOwned(s).length!==0)throw new Error('Test containers still exist; state retained');
    for(const n of [`${s.project}_db_data`,`${s.project}_uploads`])if(lines(dock(s,['volume','ls','-q']).stdout).includes(n))throw new Error('Test volume still exists; state retained');
    if(lines(dock(s,['network','ls','--format','{{.Name}}']).stdout).includes(`${s.project}_default`))throw new Error('Test network still exists; state retained');
    unlinkSync(statePath);console.log('PASS: Only the recorded disposable project and its volumes were removed.');return;
  }
  if(command==='up'){if(s.phase==='seeding')throw new Error('Previous seed may be partial. Run down then up for a fresh disposable instance.');dockerCompose(s,['up','-d']);}
  if(['check','asset-fields','liability-fields','status-order','reconciliation-batch-final-safety-fixture','reconciliation-batch-final-safety-live','reconciliation-batch-compatibility-minimal-wire','reconciliation-batch-compatibility-mixed-php-live','reconciliation-batch-compatibility-mixed-php-fixture','reconciliation-batch-compatibility-mixed-usd','reconciliation-batch-compatibility-remaining','reconciliation-batch-compatibility-diagnostic','reconciliation-batch-compatibility-live','reconciliation-batch-compatibility','reconciliation-batch-apply-undo','reconciliation-batch-fixture','reconciliation-batch-read','reconciliation-confirm-diagnostic','reconciliation-apply-diagnostic','browser-reconciliation-apply-corrected','browser-reconciliation-apply-resume','browser-reconciliation-apply','browser-reconciliation-undo','browser-reconciliation-batch-production','browser-reconciliation-batch-readonly','browser-reconciliation-preview','browser-accounts','browser-readback','audit-contract','balance-definitions','transaction-references','foreign-amounts','transaction-links','transaction-search','bulk-transactions','reconciliation-native','reconciliation-native-exact','reconciliation-native-excess','reconciliation-native-split','reconciliation-native-usd','reconciliation-rest-correction','reconciliation-rest-correction-negative','reconciliation-rest-split','reconciliation-flag-safety','reconciliation-flag-interruption','reconciliation-discovery','reconciliation-flags','reconciliation-flag-recovery','reconciliation-flag-unset','reconciliation-flag-closure','edit-preservation'].includes(command)&&s.phase!=='seeded')throw new Error('Fixture not completed; use up or recreate after partial seed');
  if(command==='retry'&&s.phase!=='seeding')throw new Error('Retry is only for an interrupted seed before fixture records exist');
  if(['check','retry','asset-fields','liability-fields','status-order','reconciliation-batch-final-safety-fixture','reconciliation-batch-final-safety-live','reconciliation-batch-compatibility-minimal-wire','reconciliation-batch-compatibility-mixed-php-live','reconciliation-batch-compatibility-mixed-php-fixture','reconciliation-batch-compatibility-mixed-usd','reconciliation-batch-compatibility-remaining','reconciliation-batch-compatibility-diagnostic','reconciliation-batch-compatibility-live','reconciliation-batch-compatibility','reconciliation-batch-apply-undo','reconciliation-batch-fixture','reconciliation-batch-read','reconciliation-confirm-diagnostic','reconciliation-apply-diagnostic','browser-reconciliation-apply-corrected','browser-reconciliation-apply-resume','browser-reconciliation-apply','browser-reconciliation-undo','browser-reconciliation-batch-production','browser-reconciliation-batch-readonly','browser-reconciliation-preview','browser-accounts','browser-readback','audit-contract','balance-definitions','transaction-references','foreign-amounts','transaction-links','transaction-search','bulk-transactions','reconciliation-native','reconciliation-native-exact','reconciliation-native-excess','reconciliation-native-split','reconciliation-native-usd','reconciliation-rest-correction','reconciliation-rest-correction-negative','reconciliation-rest-split','reconciliation-flag-safety','reconciliation-flag-interruption','reconciliation-discovery','reconciliation-flags','reconciliation-flag-recovery','reconciliation-flag-unset','reconciliation-flag-closure','edit-preservation'].includes(command))ensureBackend(s);
  await waitReady(s);
  console.log(`${command==='reconciliation-batch-final-safety-fixture'?'GATED M3.5d: two fresh PHP accounts and two split transfers only.':command==='reconciliation-batch-final-safety-live'?'GATED M3.5d: one exact first-group PUT with deliberate lost response; no retry.':command==='reconciliation-batch-compatibility-minimal-wire'?'GATED M3.5d: groups 323 and 324 minimum wire only.':command==='reconciliation-batch-compatibility-mixed-php-live'?'GATED M3.5d: group 329 journal 358 mixed deposit only.':command==='reconciliation-batch-compatibility-mixed-php-fixture'?'GATED M3.5d: fresh PHP mixed deposit fixture only.':command==='reconciliation-batch-compatibility-mixed-usd'?'GATED M3.5d: group 324 journal 350 mixed deposit only.':command==='reconciliation-batch-compatibility-remaining'?'GATED M3.5d: nine untouched compatibility cases only.':command==='reconciliation-batch-compatibility-diagnostic'?'GET-only M3.5d failed compatibility diagnosis; no retry or writes.':command==='reconciliation-batch-compatibility-live'?'GATED M3.5d: twelve exact fixture Apply and recorded Undo pairs only.':command==='reconciliation-batch-compatibility'?'GATED M3.5d: compatibility fixture creation only; no Apply or Undo.':command==='reconciliation-batch-apply-undo'?'GATED M3.5d: exact approved fixture Apply and recorded Undo only.':command==='reconciliation-batch-fixture'?'GATED M3.5d: two fresh accounts and two split groups only; no Apply or Undo.':command==='reconciliation-batch-read'?'GET-only M3.5c batch reader; no browser or writes.':command==='browser-reconciliation-undo'?'GATED M3.3b: fresh disposable apply and undo, each once.':command==='reconciliation-confirm-diagnostic'?'GET-only confirmation diagnosis; no browser or writes.':command==='reconciliation-apply-diagnostic'?'GET-only M3.2 diagnostic; no browser or writes.':command==='browser-reconciliation-apply-corrected'?'GATED CORRECTED RESUME: GET-only proof first; existing fixture only.':command==='browser-reconciliation-apply-resume'?'GATED RESUME: existing fixture only; one flag submission.':command==='browser-reconciliation-apply'?'GATED LIVE TEST: two synthetic accounts, one split group, one flag submission.':command==='browser-reconciliation-batch-production'?'GATED production browser: groups 315 and 316 only.':command==='browser-reconciliation-batch-readonly'?'Read-only batch browser and recorded recovery; no financial writes.':command==='browser-reconciliation-preview'?'GET-only headless reconciliation preview; no browser or password required.':command==='reconciliation-flag-interruption'?'Single-use flag interruption recovery; no browser or password required.':command==='reconciliation-flag-safety'?'Single-use client flag safety probe; no browser or password required.':command==='reconciliation-rest-split'?'Single-use REST split flag round trip; no browser or password required.':['reconciliation-rest-correction','reconciliation-rest-correction-negative','reconciliation-rest-split','reconciliation-flag-safety','reconciliation-flag-interruption'].includes(command)?'Single-use REST correction feasibility; no browser or password required.':command==='reconciliation-flag-closure'?'GET-only flag timestamp control; no browser or password required.':command==='reconciliation-flag-unset'?'Single-use guarded REST unset; no browser or password required.':command==='reconciliation-flag-recovery'?'GET-only interrupted flag diagnosis; no browser or password required.':command==='reconciliation-flags'?'Single-use REST flag probe; no browser or password required.':command==='reconciliation-discovery'?'Read-only discovery; no browser or password required.':['reconciliation-native','reconciliation-native-exact','reconciliation-native-excess','reconciliation-native-split','reconciliation-native-usd','reconciliation-rest-correction','reconciliation-rest-correction-negative','reconciliation-rest-split','reconciliation-flag-safety','reconciliation-flag-interruption'].includes(command)?'Playwright will open the disposable native UI.':`Open ${BASE} in a separate Chrome Incognito window.`}\nUse ONLY this synthetic account: ${s.email}`);
  if(s.phase==='new')console.log('Register this address with a new test password, skip onboarding balances (or use zero), then create a Personal Access Token under Profile > Remote access and tokens. Do not paste any personal or development token.');
  else console.log('Use an existing token for the above disposable account, or create a new one locally.');
  const token=await tokenPrompt();if(!token)throw new Error('No token supplied');
  ensureBackend(s);
  const client=apiClient(token);
  // Discovery and flag probe identity/fixture checks have GET-only access.
  const api=['reconciliation-batch-final-safety-fixture','reconciliation-batch-final-safety-live','reconciliation-batch-compatibility-minimal-wire','reconciliation-batch-compatibility-mixed-php-live','reconciliation-batch-compatibility-mixed-php-fixture','reconciliation-batch-compatibility-mixed-usd','reconciliation-batch-compatibility-remaining','reconciliation-batch-compatibility-diagnostic','reconciliation-batch-compatibility-live','reconciliation-batch-compatibility','reconciliation-batch-apply-undo','reconciliation-batch-fixture','reconciliation-batch-read','reconciliation-confirm-diagnostic','reconciliation-apply-diagnostic','browser-reconciliation-apply-corrected','browser-reconciliation-apply-resume','browser-reconciliation-apply','browser-reconciliation-undo','browser-reconciliation-batch-production','browser-reconciliation-batch-readonly','browser-reconciliation-preview','reconciliation-native-exact','reconciliation-native-excess','reconciliation-native-split','reconciliation-native-usd','reconciliation-rest-correction','reconciliation-rest-correction-negative','reconciliation-rest-split','reconciliation-flag-safety','reconciliation-flag-interruption','reconciliation-discovery','reconciliation-flags','reconciliation-flag-recovery','reconciliation-flag-unset','reconciliation-flag-closure'].includes(command)?(path,method='GET',body)=>{
    if(method!=='GET'||body!==undefined)throw new Error('Read-only identity/fixture client: write refused');return client(path,'GET');
  }:client;
  await verifyIdentity(api,s.email);
  if(command==='reconciliation-batch-final-safety-fixture'||command==='reconciliation-batch-final-safety-live'){
    const options={api,token,email:s.email,directory:local,guard:async()=>{ensureBackend(s);await verifyIdentity(api,s.email);}};
    const report=command.endsWith('-fixture')?await runFinalFixture({...options,raw:rawAuditClient(token)}):await runFinalSafety(options);
    console.log(report.passed?(command.endsWith('-fixture')?'PASS: M3.5d FINAL SAFETY FIXTURE ONLY':'PASS: M3.5d FINAL SAFETY'):'REVIEW: M3.5d final safety stopped; no retry');
    if(!report.passed)process.exitCode=1;return;
  }
  if(command==='reconciliation-batch-apply-undo'){
    const report=await runBatchApplyUndo({api,token,email:s.email,directory:local,guard:async()=>{ensureBackend(s);await verifyIdentity(api,s.email);}});
    console.log(report.passed?'PASS: M3.5d BATCH APPLY AND UNDO':'REVIEW: M3.5d batch incomplete; do not retry');
    if(!report.passed)process.exitCode=1;
    return;
  }
  if(command==='reconciliation-batch-compatibility-minimal-wire'){
    const report=await runMinimalCompatibility({api,token,email:s.email,directory:local,guard:async()=>{ensureBackend(s);await verifyIdentity(api,s.email);}});
    console.log(report.passed?'PASS: M3.5d MINIMAL WIRE COMPATIBILITY':'REVIEW: M3.5d minimal wire stopped; do not retry');
    if(!report.passed)process.exitCode=1;
    return;
  }
  if(command==='reconciliation-batch-compatibility-mixed-php-live'){
    const report=await runPhpMixedLive({api,token,email:s.email,directory:local,guard:async()=>{ensureBackend(s);await verifyIdentity(api,s.email);}});
    console.log(report.passed?'PASS: M3.5d MIXED PHP COMPATIBILITY':'REVIEW: M3.5d mixed PHP stopped; do not retry');
    if(!report.passed)process.exitCode=1;
    return;
  }
  if(command==='reconciliation-batch-compatibility-mixed-php-fixture'){
    const report=await runPhpMixedFixture({api,raw:rawAuditClient(token),token,email:s.email,directory:local,guard:async()=>{ensureBackend(s);await verifyIdentity(api,s.email);}});
    console.log(report.passed?'PASS: M3.5d FRESH PHP MIXED FIXTURE ONLY':'REVIEW: M3.5d PHP fixture incomplete; do not retry');
    if(!report.passed)process.exitCode=1;
    return;
  }
  if(command==='reconciliation-batch-compatibility-mixed-usd'){
    const report=await runMixedCompatibility({api,token,email:s.email,directory:local,guard:async()=>{ensureBackend(s);await verifyIdentity(api,s.email);}});
    console.log(report.passed?'PASS: M3.5d MIXED USD COMPATIBILITY':'REVIEW: M3.5d mixed USD stopped; do not retry');
    if(!report.passed)process.exitCode=1;
    return;
  }
  if(command==='reconciliation-batch-compatibility-remaining'){
    const report=await runRemainingCompatibility({api,token,email:s.email,directory:local,guard:async()=>{ensureBackend(s);await verifyIdentity(api,s.email);}});
    console.log(report.passed?'PASS: M3.5d REMAINING COMPATIBILITY':'REVIEW: M3.5d remaining compatibility stopped; do not retry');
    if(!report.passed)process.exitCode=1;
    return;
  }
  if(command==='reconciliation-batch-compatibility-diagnostic'){
    const report=await diagnoseCompatibilityFailure({api,token,email:s.email,directory:local,guard:async()=>{ensureBackend(s);await verifyIdentity(api,s.email);}});
    console.log(report.passed?'PASS: M3.5d READ-ONLY FAILURE DIAGNOSIS':'REVIEW: M3.5d diagnosis incomplete or changed state; no retry');
    if(!report.passed)process.exitCode=1;
    return;
  }
  if(command==='reconciliation-batch-compatibility-live'){
    const report=await runCompatibilityLive({api,token,email:s.email,directory:local,guard:async()=>{ensureBackend(s);await verifyIdentity(api,s.email);}});
    console.log(report.passed?'PASS: M3.5d COMPATIBILITY APPLY AND UNDO':'REVIEW: M3.5d compatibility round trip incomplete; do not retry');
    if(!report.passed)process.exitCode=1;
    return;
  }
  if(command==='reconciliation-batch-compatibility'){
    const report=await runCompatibilityFixture({api,raw:rawAuditClient(token),token,email:s.email,directory:local,guard:async()=>{ensureBackend(s);await verifyIdentity(api,s.email);}});
    console.log(report.passed?'PASS: M3.5d COMPATIBILITY FIXTURE ONLY':'REVIEW: M3.5d compatibility fixture incomplete; do not retry');
    if(!report.passed)process.exitCode=1;
    return;
  }
  if(command==='reconciliation-batch-fixture'){
    const report=await runBatchFixture({api,raw:rawAuditClient(token),token,email:s.email,directory:local,guard:async()=>{ensureBackend(s);await verifyIdentity(api,s.email);}});
    console.log(report.passed?'PASS: M3.5d FIXTURE ONLY':'REVIEW: M3.5d fixture incomplete; do not retry');
    if(!report.passed)process.exitCode=1;
    return;
  }
  if(command==='reconciliation-batch-read'){
    const report=await runBatchReadProbe({api,token,directory:local,guard:async()=>{ensureBackend(s);await verifyIdentity(api,s.email);}});
    console.log(report.passed?'PASS: M3.5c LIVE READ ONLY':'REVIEW: M3.5c live reader blocked or incomplete');
    if(!report.passed)process.exitCode=1;
    return;
  }
  if(command==='reconciliation-confirm-diagnostic'){
    const report=await diagnoseConfirmation({api,email:s.email,directory:local,guard:async()=>{ensureBackend(s);await verifyIdentity(api,s.email);}});
    console.log(`Diagnostic evidence: ${join(local,confirmDiagnosticName)}`);
    console.log(`GET-only confirmation diagnosis: ${report.probe?.checkpoint??'child stopped'}; no writes.`);
    if(!report.targetPreserved||!report.evidencePreserved||!report.operationDirectoryEmpty||report.relay?.blocked!==0||report.relay?.errors!==0||report.childExit!==0||!report.probe||report.probe.failed||report.failed)process.exitCode=1;
    return;
  }
  if(command==='reconciliation-apply-diagnostic'){
    let report;
    try{report=await diagnoseApply({api,email:s.email,directory:local,guard:async()=>{ensureBackend(s);await verifyIdentity(api,s.email);}});}
    catch{throw Error('GET-only diagnostic stopped before saving a new report; check retained attempt, empty operation directory and diagnostic file existence. Do not delete evidence.');}
    console.log(`Diagnostic evidence: ${join(local,diagnosticName)}`);
    console.log(`GET-only diagnostic: ${report.checkpoint}; snapshot ${report.snapshotComplete?'complete':'stopped'}; no writes.`);
    if(!report.originalFixturePreserved||!report.evidencePreserved||!report.operationDirectoryEmpty)process.exitCode=1;
    return;
  }
  if(command==='reconciliation-discovery'){
    await check(api);
    const reportPath=join(local,`reconciliation-discovery-${hex(5)}.md`);
    const secrets=[token,s.appKey,s.dbPassword,s.rootPassword].filter(Boolean);
    const redact=value=>secrets.reduce((out,secret)=>out.split(secret).join('[redacted]'),String(value));
    writeFileSync(reportPath,'# Disposable Firefly 6.7.8 — M3.0 correction discovery\n\nExisting synthetic native reference 613f1f231c; GET only.\n\n```text\n',{mode:0o600,flag:'wx'});
    const log=value=>{const line=redact(value);console.log(line);appendFileSync(reportPath,line+'\n');};
    const guard=async()=>{ensureBackend(s);await verifyIdentity(api,s.email);};
    const raw=rawAuditClient(token);
    const get=(path,method='GET',body)=>{if(method!=='GET'||body!==undefined)throw new Error('Read-only discovery: write refused');return raw(path,'GET');};
    try{const result=await discoverReconciliation(get,{guard,log});if(result.incomplete)process.exitCode=1;}
    catch{log('INCOMPLETE: reference identity, transport or read-back verification stopped. No writes or automatic retries.');process.exitCode=1;}
    finally{
      try{await guard();await check(api);log('PASS: Original M0.3 fixture preserved after read-only discovery');}
      catch{log('INCOMPLETE: final fixture verification failed');process.exitCode=1;}
      finally{appendFileSync(reportPath,'```\n');console.log(`Audit report: ${reportPath}`);}
    }
    return;
  }
  if(command==='reconciliation-flag-closure'){
    const files=[originalReport,attemptMarker,recoveryReport,unsetReport,unsetMarker].map(name=>join(local,name));
    const prior=files.map(path=>readFileSync(path,'utf8'));
    const evidence=reviewedClosureEvidence(...prior);
    const reportPath=join(local,closureReport);
    const secrets=[token,s.appKey,s.dbPassword,s.rootPassword].filter(Boolean);
    const redact=value=>secrets.reduce((out,secret)=>out.split(secret).join('[redacted]'),String(value));
    writeFileSync(reportPath,'# Disposable Firefly 6.7.8 — M3.0 flag closure control\n\nGET only; no new flag writes.\n\n```text\n',{mode:0o600,flag:'wx'});
    const log=value=>appendFileSync(reportPath,redact(value)+'\n');
    const retained=()=>files.every((path,i)=>readFileSync(path,'utf8')===prior[i]);
    const guard=async()=>{ensureBackend(s);await verifyIdentity(api,s.email);if(!retained())throw new Error('Prior evidence changed');};
    const raw=closureTransport(rawAuditClient(token));
    let result={complete:false,incomplete:1,writes:0},fixtureBefore=false,fixtureAfter=false,priorRetained=false;
    async function fixture(){const print=console.log;try{console.log=(...args)=>log(args.join(' '));await check(api);}finally{console.log=print;}}
    try{await guard();await fixture();fixtureBefore=true;result=await probeFlagClosure(raw,{evidence,guard,log});}
    catch{log('INCOMPLETE: closure preflight or report failure');}
    finally{
      try{await guard();await fixture();fixtureAfter=true;}catch{log('INCOMPLETE: final fixture verification failed');}
      try{priorRetained=retained();}catch{/* unavailable */}
      const complete=result.complete&&fixtureBefore&&fixtureAfter&&priorRetained;
      log('CLOSURE RESULT '+JSON.stringify({...result,fixtureBefore,fixtureAfter,priorRetained,complete,incomplete:complete?0:1}));appendFileSync(reportPath,'```\n');
      console.log(`CLOSURE: ${complete?'CONTROLS PASSED — REVIEW REQUIRED':'REVIEW / INCOMPLETE'}; writes=0; flag=${result.flag??'unknown'}; timestamp controls=${result.timestampControls??0}`);
      console.log(`Fixture: before=${fixtureBefore?'PASS':'FAIL'}; after=${fixtureAfter?'PASS':'FAIL'}; prior retained=${priorRetained}`);console.log(`Report: ${closureReport}`);
      if(!complete)process.exitCode=1;
    }
    return;
  }
  if(command==='reconciliation-flag-unset'){
    const files=[originalReport,attemptMarker,recoveryReport].map(name=>join(local,name));
    const prior=files.map(path=>readFileSync(path,'utf8'));
    const evidence=reviewedUnsetEvidence(...prior);
    const marker=join(local,unsetMarker),reportPath=join(local,unsetReport);
    if(existsSync(marker))throw new Error('Prior unset attempt recorded; stop for review');
    const secrets=[token,s.appKey,s.dbPassword,s.rootPassword].filter(Boolean);
    const redact=value=>secrets.reduce((out,secret)=>out.split(secret).join('[redacted]'),String(value));
    writeFileSync(reportPath,'# Disposable Firefly 6.7.8 — M3.0 guarded flag unset\n\nOne recorded twin; prior reports and markers retained.\n\n```text\n',{mode:0o600,flag:'wx'});
    const log=value=>appendFileSync(reportPath,redact(value)+'\n');
    const retained=()=>files.every((path,i)=>readFileSync(path,'utf8')===prior[i]);
    const guard=async()=>{ensureBackend(s);await verifyIdentity(api,s.email);if(!retained())throw new Error('Prior evidence changed');};
    let claimed=false;
    const claim=()=>{if(!retained())throw new Error('Prior evidence changed');writeFileSync(marker,unsetReport+'\n',{mode:0o600,flag:'wx'});claimed=true;};
    const raw=guardedUnsetTransport(rawAuditClient(token),()=>claimed&&existsSync(marker)&&readFileSync(marker,'utf8').trim()===unsetReport);
    let result={attempts:0,complete:false,incomplete:1},fixtureBefore=false,fixtureAfter=false,priorRetained=false;
    async function fixture(){const print=console.log;try{console.log=(...args)=>log(args.join(' '));await check(api);}finally{console.log=print;}}
    try{await guard();await fixture();fixtureBefore=true;result=await probeFlagUnset(raw,{evidence,guard,claim,log});}
    catch{log('INCOMPLETE: unset preflight or report failure; no retry.');}
    finally{
      try{await guard();await fixture();fixtureAfter=true;}catch{log('INCOMPLETE: final fixture verification failed');}
      try{priorRetained=retained();}catch{/* evidence unavailable */}
      const complete=result.complete&&fixtureBefore&&fixtureAfter&&priorRetained&&claimed;
      log('UNSET RESULT '+JSON.stringify({...result,fixtureBefore,fixtureAfter,priorRetained,complete}));appendFileSync(reportPath,'```\n');
      console.log(`UNSET: ${complete?'CONTRACT OBSERVED — REVIEW REQUIRED':'REVIEW / INCOMPLETE'}; attempts=${result.attempts}; flag=${result.comparison?.flag??'unknown'}; title=${result.comparison?.titleForm??'unknown'}`);
      console.log(`Original fixture: before=${fixtureBefore?'PASS':'FAIL'}; after=${fixtureAfter?'PASS':'FAIL'}; prior retained=${priorRetained}`);console.log(`Report: ${unsetReport}`);
      if(!complete)process.exitCode=1;
    }
    return;
  }
  if(command==='reconciliation-flag-recovery'){
    const marker=join(local,attemptMarker), prior=join(local,originalReport), reportPath=join(local,recoveryReport);
    const priorText=readFileSync(prior,'utf8'),markerText=readFileSync(marker,'utf8');
    const evidence=readInterruptedEvidence(priorText,markerText);
    const secrets=[token,s.appKey,s.dbPassword,s.rootPassword].filter(Boolean);
    const redact=value=>secrets.reduce((out,secret)=>out.split(secret).join('[redacted]'),String(value));
    writeFileSync(reportPath,'# Disposable Firefly 6.7.8 — M3.0 interrupted flag diagnostic\n\nGET only; prior attempt and report retained.\n\n```text\n',{mode:0o600,flag:'wx'});
    const log=value=>appendFileSync(reportPath,redact(value)+'\n');
    const guard=async()=>{ensureBackend(s);await verifyIdentity(api,s.email);};
    const raw=readOnlyRecoveryTransport(rawAuditClient(token));
    let result={incomplete:1,mismatches:0,flag:null,titleForm:'unknown',writes:0,disposition:'preflight-or-transport-failed'},fixtureBefore=false,fixtureAfter=false,priorRetained=false;
    async function fixture(){
      const print=console.log;
      try{console.log=(...args)=>log(args.join(' '));await check(api);}
      finally{console.log=print;}
    }
    try{await guard();await fixture();fixtureBefore=true;result=await diagnoseInterruptedFlag(raw,{evidence,guard,log});}
    catch{log('INCOMPLETE: diagnostic preflight or read-back stopped; no writes.');}
    finally{
      try{await guard();await fixture();fixtureAfter=true;}catch{log('INCOMPLETE: final fixture verification failed');}
      try{priorRetained=readFileSync(prior,'utf8')===priorText&&readFileSync(marker,'utf8')===markerText;if(!priorRetained)log('INCOMPLETE: prior evidence or marker changed');}catch{log('INCOMPLETE: prior evidence or marker changed');}
      const complete=result.incomplete===0&&result.mismatches===0&&fixtureBefore&&fixtureAfter&&priorRetained;
      log('RECOVERY RESULT '+JSON.stringify({...result,fixtureBefore,fixtureAfter,priorRetained,complete}));
      appendFileSync(reportPath,'```\n');
      console.log(`RECOVERY: ${complete?'DIAGNOSTIC COMPLETE — REVIEW REQUIRED':'REVIEW / INCOMPLETE'}; flag=${result.flag}; title=${result.titleForm}; mismatches=${result.mismatches}; incomplete=${result.incomplete}; writes=0`);
      console.log(`Original fixture: before=${fixtureBefore?'PASS':'FAIL'}; after=${fixtureAfter?'PASS':'FAIL'}; prior retained=${priorRetained}`);
      console.log(`Report: ${recoveryReport}`);
      if(!complete)process.exitCode=1;
    }
    return;
  }
  if(command==='reconciliation-flags'){
    const marker=join(local,'reconciliation-flags-613f1f231c.attempt');
    if(existsSync(marker))throw new Error('Prior flag write attempt recorded; stop for review, do not remove marker');
    const reportPath=join(local,'reconciliation-flags-613f1f231c.md');
    const secrets=[token,s.appKey,s.dbPassword,s.rootPassword].filter(Boolean);
    const redact=value=>secrets.reduce((out,secret)=>out.split(secret).join('[redacted]'),String(value));
    writeFileSync(reportPath,'# Disposable Firefly 6.7.8 — M3.0 REST flag probe\n\nRecorded synthetic twin only; no correction writes.\n\n```text\n',{mode:0o600,flag:'wx'});
    const log=value=>{const line=redact(value);console.log(line);appendFileSync(reportPath,line+'\n');};
    const guard=async()=>{ensureBackend(s);await verifyIdentity(api,s.email);};
    const claim=()=>writeFileSync(marker,reportPath.split(/[\\/]/).pop()+'\n',{mode:0o600,flag:'wx'});
    const direct=rawAuditClient(token);
    let writes=0;
    const raw=(path,method='GET',body)=>{
      if(method==='GET'&&body===undefined)return direct(path,'GET');
      if(method!=='PUT'||path!=='transactions/291'||!existsSync(marker)||writes>=2||body?.apply_rules!==false||body?.fire_webhooks!==false||body?.group_title!==null||body?.transactions?.length!==1||body.transactions[0].transaction_journal_id!=='302'||body.transactions[0].reconciled!==(writes===0))throw new Error('Flag probe transport refused');
      writes++;return direct(path,'PUT',body);
    };
    try{await guard();await check(api);const result=await probeReconciliationFlags(raw,{guard,claim,log});if(result.incomplete)process.exitCode=1;}
    catch{log('INCOMPLETE: flag probe stopped; no automatic retries.');process.exitCode=1;}
    finally{
      try{await guard();await check(api);log('PASS: Original M0.3 fixture preserved after flag probe');}
      catch{log('INCOMPLETE: final fixture verification failed');process.exitCode=1;}
      finally{appendFileSync(reportPath,'```\n');console.log(`Audit report: ${reportPath}`);}
    }
    return;
  }
  if(['reconciliation-native-exact','reconciliation-native-excess','reconciliation-native-split','reconciliation-native-usd','reconciliation-rest-correction','reconciliation-rest-correction-negative','reconciliation-rest-split','reconciliation-flag-safety','reconciliation-flag-interruption'].includes(command)){
    const recovery=command==='reconciliation-flag-interruption',safety=command==='reconciliation-flag-safety',restSplit=command==='reconciliation-rest-split'||safety||recovery,negative=command==='reconciliation-rest-correction-negative',rest=command==='reconciliation-rest-correction'||negative||restSplit,usd=command==='reconciliation-native-usd',split=command==='reconciliation-native-split',excess=command==='reconciliation-native-excess',scenario=recovery?'flag-interruption':safety?'flag-safety':restSplit?'rest-split':usd?'usd':split?'split':rest?(negative?'negative':'positive'):excess?'excess':'exact',upper=recovery?'FLAG INTERRUPTION':safety?'FLAG SAFETY':restSplit?'REST SPLIT':rest?'REST CORRECTION':scenario.toUpperCase();
    const files=[originalReport,attemptMarker,recoveryReport,unsetReport,unsetMarker,closureReport,...((excess||split||usd||rest)?['reconciliation-native-exact.md']:[]),...((split||usd||rest)?['reconciliation-native-excess.md','reconciliation-native-split.md']:[]),...((usd||rest)?['reconciliation-native-split-corrected.md']:[]),...(rest?['reconciliation-native-usd.md']:[]),...((negative||restSplit)?['reconciliation-rest-correction-positive.md','reconciliation-rest-correction-positive.attempt','M3.0-rest-error-diagnosis.log','M3.0-rest-validator-source.txt']:[]),...(restSplit?['reconciliation-rest-correction-negative.md','reconciliation-rest-correction-negative.attempt','M3.0-rest-negative-diagnosis.txt']:[]),...((safety||recovery)?['reconciliation-rest-split.md','reconciliation-rest-split-set.attempt','reconciliation-rest-split-unset.attempt']:[]),...(recovery?['reconciliation-flag-safety.md','reconciliation-flag-safety-set.attempt','reconciliation-flag-safety-unset.attempt']:[])].map(name=>join(local,name));
    const prior=files.map(path=>readFileSync(path,'utf8'));
    const evidence=reviewedClosureEvidence(...prior.slice(0,5));
    if(createHash('sha256').update(prior[5].replace(/\r\n/g,'\n')).digest('hex')!=='1cf1cec86bafd2e82c27291f6ebfbcbc4f5381fef7791994283977df77057975')throw new Error('Reviewed closure report differs; refusing exact native probe');
    let exactDetails=[];
    if(excess||split||usd||rest){
      if(createHash('sha256').update(prior[6].replace(/\r\n/g,'\n')).digest('hex')!=='bbd927121354bbb51ed1429021c8fbc74bb132a66bbd86f381919c0c62f0cbfd')throw new Error('Reviewed exact report differs; refusing excess probe');
      const lines=prior[6].split(/\r?\n/).filter(x=>x.startsWith('EXACT SNAPSHOT '));
      if(lines.length!==2)throw new Error('Reviewed exact snapshots missing');
      exactDetails=JSON.parse(lines[1].slice('EXACT SNAPSHOT '.length)).details;
    }
    if(split||usd||rest){
      if(createHash('sha256').update(prior[7].replace(/\r\n/g,'\n')).digest('hex')!=='6fc11962d7f2149073ead808ab72056d818077fa79fdfc5c14bcb6ca4cac314f')throw new Error('Reviewed excess report differs; refusing split probe');
      const snapshots=prior[7].split(/\r?\n/).filter(x=>x.startsWith('EXCESS SNAPSHOT '));
      const correction=prior[7].split(/\r?\n/).filter(x=>x.startsWith('EXCESS CORRECTION '));
      if(snapshots.length!==2||correction.length!==1)throw new Error('Reviewed excess snapshots missing');
      exactDetails.push(...JSON.parse(snapshots[1].slice('EXCESS SNAPSHOT '.length)).details,JSON.parse(correction[0].slice('EXCESS CORRECTION '.length)).group);
    }
    if((split||usd||rest)&&createHash('sha256').update(prior[8].replace(/\r\n/g,'\n')).digest('hex')!=='cc37bedd1f895a4ed982f9c31fe5feddf562ada4307b4e6b610d6a1cf6ef9dc7')throw new Error('Reviewed failed split report differs; refusing corrected run');
    if(usd||rest){
      if(createHash('sha256').update(prior[9].replace(/\r\n/g,'\n')).digest('hex')!=='01c78e3997e7dccaadcc1fc18b0e9cee2ebc73b1019675f4b7eb4d0e1ba4dabb')throw new Error('Reviewed corrected split report differs; refusing USD probe');
      const snapshot=prior[9].split(/\r?\n/).filter(x=>x.startsWith('SPLIT AFTER '));
      if(snapshot.length!==1)throw new Error('Reviewed split snapshot missing');
      exactDetails.push(...JSON.parse(snapshot[0].slice('SPLIT AFTER '.length)).details);
    }
    if(rest){
      if(createHash('sha256').update(prior[10].replace(/\r\n/g,'\n')).digest('hex')!=='352d9ab2a8719a4733070fcf72ac601e9e512101cd2adcc37a6e2cce3e5cf13c')throw new Error('Reviewed USD report differs; refusing REST correction probe');
      const snaps=prior[10].split(/\r?\n/).filter(x=>x.startsWith('USD SNAPSHOT ')),correction=prior[10].split(/\r?\n/).filter(x=>x.startsWith('USD CORRECTION '));
      if(snaps.length!==2||correction.length!==1)throw new Error('Reviewed USD snapshots missing');
      exactDetails.push(...JSON.parse(snaps[1].slice('USD SNAPSHOT '.length)).details,JSON.parse(correction[0].slice('USD CORRECTION '.length)).group);
    }
    if(negative||restSplit){
      const expectedDigests={11:'2ab7f8e64afa1452b112bbfc1f8511295e00f14392b21d5ad779f75b77d11239',13:'84a06b49d2130f5ff53a69a19b86fcbdf52af20f8dd62d22dda45c731d12ce3d',14:'bb7994c24e70f270ce94cb182f0b4ecd142e917fe91f8b328eebde8933a75efb'};
      for(const [i,digest] of Object.entries(expectedDigests))if(createHash('sha256').update(prior[i].replace(/\r\n/g,'\n')).digest('hex')!==digest)throw new Error('Reviewed Stage 5 evidence differs; refusing negative probe');
      if(prior[12].trim()!=='reconciliation-rest-correction-positive.md')throw new Error('Positive attempt marker differs');
      const before=JSON.parse(prior[11].split(/\r?\n/).find(x=>x.startsWith('REST BEFORE ')).slice('REST BEFORE '.length));
      const after=JSON.parse(prior[11].split(/\r?\n/).find(x=>x.startsWith('REST AFTER ')).slice('REST AFTER '.length));
      if(JSON.stringify(before)!==JSON.stringify(after))throw new Error('Positive snapshot mismatch');
      exactDetails.push(...after.details);
    }
    if(restSplit){
      for(const [i,digest] of Object.entries({15:'61148d9efd5a6fd55fa3335e250186d134c3d212460b17bba33a31d14974fad0',17:'bc4c79dac7df2dfea892d135b971c09c982e3c230e2d784faa25946d3179ed6a'}))if(createHash('sha256').update(prior[i].replace(/\r\n/g,'\n')).digest('hex')!==digest)throw new Error('Reviewed negative evidence differs');
      if(prior[16].trim()!=='reconciliation-rest-correction-negative.md')throw new Error('Negative attempt marker differs');
      const before=JSON.parse(prior[15].split(/\r?\n/).find(x=>x.startsWith('REST BEFORE ')).slice('REST BEFORE '.length));
      const after=JSON.parse(prior[15].split(/\r?\n/).find(x=>x.startsWith('REST AFTER ')).slice('REST AFTER '.length));
      const result=JSON.parse(prior[15].split(/\r?\n/).find(x=>x.startsWith('REST CORRECTION RESULT ')).slice('REST CORRECTION RESULT '.length));
      if(JSON.stringify(before)!==JSON.stringify(after)||!result.complete||result.status!==422||result.comparison?.disposition!=='rejected-confirmed-unchanged')throw new Error('Negative snapshot mismatch');
      exactDetails.push(...after.details);
    }
    if(safety||recovery){
      if(createHash('sha256').update(prior[18].replace(/\r\n/g,'\n')).digest('hex')!=='d8fd6280125c5c9a38b59a1882dc226fe9dfc6caf44f12a17be72144c8b43c91')throw new Error('Reviewed REST split report differs');
      if(prior.slice(19,21).some(x=>x.trim()!=='reconciliation-rest-split.md'))throw new Error('REST split attempt marker differs');
      const extract=tag=>JSON.parse(prior[18].split(/\r?\n/).find(x=>x.startsWith(tag+' {')).slice(tag.length+1));
      const before=extract('SPLIT BEFORE'),after=extract('REST SPLIT UNSET AFTER'),result=extract('REST SPLIT RESULT');
      if(JSON.stringify(before)!==JSON.stringify(after)||!result.complete||result.attempts!==2||!result.roundTrip)throw new Error('REST split round trip not established');
      exactDetails.push(...after.details);
    }
    if(recovery){
      if(createHash('sha256').update(prior[21].replace(/\r\n/g,'\n')).digest('hex')!=='d798495595c9d2eef0234952caa3ae7930176eb07095089c62a4723f1652ef6a')throw new Error('Reviewed flag safety report differs');
      if(prior.slice(22,24).some(x=>x.trim()!=='reconciliation-flag-safety.md'))throw new Error('Flag safety attempt marker differs');
      const extract=tag=>JSON.parse(prior[21].split(/\r?\n/).find(x=>x.startsWith(tag+' {')).slice(tag.length+1));
      const before=extract('SPLIT BEFORE'),after=extract('REST SPLIT UNSET AFTER'),result=extract('FLAG SAFETY RESULT');
      if(JSON.stringify(before)!==JSON.stringify(after)||!result.complete||result.attempts!==2||!result.roundTrip||!result.safety)throw new Error('Flag safety round trip not established');
      exactDetails.push(...after.details);
    }
    const retained=()=>files.every((path,i)=>readFileSync(path,'utf8')===prior[i]);
    const nonce=hex(5),reportName=recovery?'reconciliation-flag-interruption.md':safety?'reconciliation-flag-safety.md':restSplit?'reconciliation-rest-split.md':rest?`reconciliation-rest-correction-${scenario}.md`:split?'reconciliation-native-split-corrected.md':`reconciliation-native-${scenario}.md`,reportPath=join(local,reportName);
    const secrets=[token,s.appKey,s.dbPassword,s.rootPassword].filter(Boolean);
    const redact=value=>secrets.reduce((out,secret)=>out.split(secret).join('[redacted]'),String(value));
    // Exclusive creation is a persistent single-run barrier, even if setup stops.
    writeFileSync(reportPath,`# Disposable Firefly 6.7.8 — M3.0 ${recovery?'REST flag interruption recovery':safety?'REST flag client safety':restSplit?'REST split flag feasibility':rest?`${scenario} REST correction feasibility`:`native ${scenario} reference`}\n\nSynthetic records only. ${restSplit?'Fresh ordinary split fixtures and at most two verified flag PUTs.':rest?'Fresh ordinary fixtures and at most one REST correction POST.':'One run; no reconciliation REST writes.'}\n\n\`\`\`text\n`,{mode:0o600,flag:'wx'});
    const log=value=>appendFileSync(reportPath,redact(value)+'\n');
    const guard=async()=>{
      ensureBackend(s);await verifyIdentity(api,s.email);if(!retained())throw new Error('Prior evidence changed');
      for(const expected of [...evidence.after.details,...exactDetails]){const row=(await api(`transactions/${expected.id}`))?.data;if(JSON.stringify(groupView(row))!==JSON.stringify(groupView(expected)))throw new Error('Prior reference changed');}
    };
    async function fixture(){const print=console.log;try{console.log=(...args)=>log(args.join(' '));await check(api);}finally{console.log=print;}}
    let browser,password,result={incomplete:1},fixtureBefore=false,fixtureAfter=false,priorRetained=false,cleanup=true;
    try{
      await guard();await fixture();fixtureBefore=true;log('RUN '+JSON.stringify({nonce,scenario}));
      if(restSplit){
        const markers=[true,false].map(flag=>join(local,`reconciliation-${recovery?'flag-interruption':safety?'flag-safety':'rest-split'}-${flag?'set':'unset'}.attempt`));
        if(markers.some(existsSync))throw new Error('Prior split attempt retained');
        result=await probeRestSplit(api,rawAuditClient(token),{nonce,guard,log,safety,recovery,claim:flag=>writeFileSync(markers[flag?0:1],reportName+'\n',{mode:0o600,flag:'wx'})});
      }else if(rest){
        const raw=rawAuditClient(token),marker=join(local,`reconciliation-rest-correction-${scenario}.attempt`);
        if(existsSync(marker))throw new Error('Prior correction attempt retained');
        const ctx=await prepareCorrectionFixture(raw,{nonce,guard,log,scenario});log('REST CONTEXT '+JSON.stringify(ctx));
        result=await probeRestCorrection(raw,{ctx,guard,log,claim:()=>writeFileSync(marker,reportName+'\n',{mode:0o600,flag:'wx'})});
      }else{
      const chromium=loadChromium();password=await nativePasswordPrompt();if(!password)throw new Error('No disposable password');secrets.push(password);
      browser=await openNativeBrowser({chromium,email:s.email,password,guard,log,artifactDir:join(local,`reconciliation-native-${scenario}-${nonce}-screenshots`)});password='';
      if(split){
        const raw=rawAuditClient(token);
        const setupOnly=(path,method='GET',body)=>{
          if(method==='GET'&&body===undefined)return raw(path,'GET');
          if(method==='POST'&&path==='accounts'&&body?.type==='asset'&&body?.name?.startsWith(`Parity M30 ${nonce} `))return raw(path,method,body);
          if(method==='POST'&&path==='transactions'&&body?.group_title?.startsWith(`Parity M30 ${nonce} `)&&body?.transactions?.length===2&&body.transactions.every(t=>t.type==='transfer'&&t.reconciled===false&&t.description?.startsWith(`Parity M30 ${nonce} `))&&body.apply_rules===false&&body.fire_webhooks===false&&body.error_if_duplicate_hash===true){assertSplitGeometry(body.transactions);return raw(path,method,body);}
          throw new Error('Split fixture-only transport refused mutation');
        };
        result=await probeNativeSplit(api,setupOnly,{nonce,log,guard,confirmNative:args=>browser.reconcile(args)});
      }else if(usd){
        const raw=rawAuditClient(token),prefix=`Parity M30 ${nonce} `;
        const setupOnly=(path,method='GET',body)=>{
          if(method==='GET'&&body===undefined)return raw(path,'GET');
          if(method==='POST'&&path==='accounts'&&body?.name?.startsWith(prefix)&&(body.type==='revenue'||(body.type==='asset'&&body.currency_code==='USD')))return raw(path,method,body);
          if(method==='POST'&&path==='transactions'&&body?.transactions?.length===1&&body.apply_rules===false&&body.fire_webhooks===false&&body.error_if_duplicate_hash===true){const t=body.transactions[0];if(t.type==='deposit'&&t.currency_code==='USD'&&t.amount==='20.00'&&t.reconciled===false&&t.description?.startsWith(prefix))return raw(path,method,body);}
          throw new Error('USD fixture-only transport refused mutation');
        };
        result=await probeNativeReconciliation(api,setupOnly,{nonce,scenario,log,guard,confirmNative:args=>browser.reconcile(args)});
      }else result=await probeNativeReconciliation(api,rawAuditClient(token),{nonce,scenario,log,guard,confirmNative:args=>browser.reconcile(args)});
      }
    }catch{log(`INCOMPLETE: ${restSplit?'REST split':rest?'REST correction':'native '+scenario} setup, browser, transport or read-back stopped. No automatic retry.`);}
    finally{
      password='';try{await browser?.close();}catch{cleanup=false;log('INCOMPLETE: browser cleanup failed');}
      try{await guard();await fixture();fixtureAfter=true;}catch{log('INCOMPLETE: final fixture or reference verification failed');}
      try{priorRetained=retained();}catch{/* unavailable */}
      const complete=result.incomplete===0&&(!safety||result.safety===true)&&(!recovery||result.recovery===true)&&fixtureBefore&&fixtureAfter&&priorRetained&&cleanup;
      log(upper+' RESULT '+JSON.stringify({complete,incomplete:complete?0:1,fixtureBefore,fixtureAfter,priorRetained,cleanup,nonce,...(restSplit?{attempts:result.attempts??null,roundTrip:result.roundTrip??false,...(safety?{safety:result.safety??false}:{}),...(recovery?{recovery:result.recovery??false}:{}),comparison:result.comparison??null}:rest?{attempts:result.attempts??0,status:result.status??null,comparison:result.comparison??null}:{})}));appendFileSync(reportPath,'```\n');
      console.log(`${recovery?'FLAG INTERRUPTION':safety?'FLAG SAFETY':restSplit?'REST SPLIT':rest?'REST CORRECTION':`NATIVE ${upper}`}: ${complete?'OBSERVED — REVIEW REQUIRED':'REVIEW / INCOMPLETE'}; fixture before=${fixtureBefore}; after=${fixtureAfter}; prior retained=${priorRetained}`);
      console.log(`Report: ${reportName}`);if(!complete)process.exitCode=1;
    }
    return;
  }
  if(command==='reconciliation-native'){
    await check(api);
    const nonce=hex(5),reportPath=join(local,`reconciliation-native-${nonce}.md`);
    const secrets=[token,s.appKey,s.dbPassword,s.rootPassword].filter(Boolean);
    const redact=value=>secrets.reduce((out,secret)=>out.split(secret).join('[redacted]'),String(value));
    writeFileSync(reportPath,'# Disposable Firefly 6.7.8 — M3.0 native reference\n\nSynthetic records only; no reconciliation API writes.\n\n```text\n',{mode:0o600,flag:'wx'});
    const log=value=>{const line=redact(value);console.log(line);appendFileSync(reportPath,line+'\n');};
    const guard=async()=>{ensureBackend(s);await verifyIdentity(api,s.email);};
    let browser,password;
    try {
      const chromium=loadChromium();password=await nativePasswordPrompt();if(!password)throw new Error('No disposable login password supplied');
      secrets.push(password);
      browser=await openNativeBrowser({chromium,email:s.email,password,guard,log,artifactDir:join(local,`reconciliation-native-${nonce}-screenshots`)});password='';
      const result=await probeNativeReconciliation(api,rawAuditClient(token),{nonce,log,guard,confirmNative:args=>browser.reconcile(args)});if(result.incomplete)process.exitCode=1;
    }
    catch(error) {log('INCOMPLETE: native reference setup/read-back stopped: '+String(error.message).split(/\r?\n/)[0].slice(0,200)+'. No automatic retry.');process.exitCode=1;}
    finally {
      password='';try{await browser?.close();}catch{log('INCOMPLETE: browser cleanup failed');process.exitCode=1;}
      try {await guard();await check(api);log('PASS: Original M0.3 fixture preserved after native observation');}
      catch {log('INCOMPLETE: final fixture verification failed');process.exitCode=1;}
      finally {appendFileSync(reportPath,'```\n');console.log(`Audit report: ${reportPath}`);}
    }
    return;
  }
  if(command==='edit-preservation'){
    await check(api);
    try { const count=await probeEditPreservation(api,rawAuditClient(token)); console.log(`PASS: ${count}/4 edit-preservation contract checks`); }
    finally { ensureBackend(s); await verifyIdentity(api,s.email); await check(api); }
    return;
  }
  if(command==='audit-contract'||command==='balance-definitions'||command==='transaction-references'||command==='foreign-amounts'||command==='transaction-links'||command==='transaction-search'||command==='bulk-transactions'){
    await check(api);
    const nonce=hex(5), reportPath=join(local,`${command}-${nonce}.md`);
    const secrets=[token,s.appKey,s.dbPassword,s.rootPassword].filter(Boolean);
    const redact=value=>secrets.reduce((out,secret)=>out.split(secret).join('[redacted]'),String(value));
    writeFileSync(reportPath,'# Disposable Firefly 6.7.8 — Contract observations\n\nSynthetic test data only. Output includes selected API response fields, not credentials or headers.\n\n```text\n',{mode:0o600});
    const log=value=>{const line=redact(value);console.log(line);appendFileSync(reportPath,line+'\n');};
    let result;
    try { result=command==='bulk-transactions' ? await probeBulkTransactions(api,rawAuditClient(token),{nonce,log}) : command==='transaction-search' ? await probeTransactionSearch(api,rawAuditClient(token),{nonce,log}) : command==='transaction-links' ? await probeTransactionLinks(api,rawAuditClient(token,{allowLinkDeletion:true}),{nonce,log}) : command==='foreign-amounts' ? await probeForeignAmounts(api,rawAuditClient(token),{nonce,log}) : command==='transaction-references' ? await probeTransactionReferences(api,rawAuditClient(token),{nonce,log}) : await probeAudit(api,rawAuditClient(token),{nonce,redact,log,sections:command==='balance-definitions'?['I3','I4','I7']:null}); }
    catch(error){ if(command==='bulk-transactions')log('INCOMPLETE bulk transaction probe: '+redact(String(error.message)).split(/\r?\n/)[0].slice(0,240)); if(command==='transaction-search')log('INCOMPLETE transaction search probe: '+redact(String(error.message)).split(/\r?\n/)[0].slice(0,240)); if(command==='transaction-links')log('INCOMPLETE transaction links probe; see local terminal for failure.'); if(command==='foreign-amounts')log('INCOMPLETE foreign amount probe; see local terminal for failure.'); if(command==='transaction-references')log('INCOMPLETE transaction reference probe; see local terminal for failure.'); throw error; }
    finally {
      try { ensureBackend(s); await verifyIdentity(api,s.email); await check(api); log('PASS: Original M0.3 fixture preserved after audit observations'); }
      catch(error){log('INCOMPLETE final fixture verification: '+redact(error.message));throw error;}
      finally { appendFileSync(reportPath,'```\n');console.log(`Audit report: ${reportPath}`); }
    }
    if(!result||result.incomplete>0||result.mismatches>0)process.exitCode=1;
    return;
  }
  if(command==='browser-readback'){
    // Complete the final read-only checks on an existing run, without rebuilding or writing.
    const runId=process.argv[3];
    await check(api);
    await verifyBrowserFixture(api,runId);
    console.log('PASS: Direct Firefly read-back: fourteen expected browser accounts, five account balances and four unique transaction amounts');
    await verifyCounterpartyFixture(api,runId);
    console.log('PASS: Direct Firefly read-back: counterparty metadata, four entries and unchanged cash');
    ensureBackend(s);await verifyIdentity(api,s.email);await check(api);
    console.log('PASS: Original M0.3 fixture preserved');
    console.log('PASS: ACCOUNT BROWSER READ-BACK (M1.1–M1.5; no browser tests rerun)');
    return;
  }
  if(command==='browser-accounts'||command==='browser-reconciliation-batch-production'||command==='browser-reconciliation-batch-readonly'||command==='browser-reconciliation-preview'||command==='browser-reconciliation-apply'||command==='browser-reconciliation-apply-resume'||command==='browser-reconciliation-apply-corrected'||command==='browser-reconciliation-undo'){
    await runAccountBrowser({token,api,email:s.email,assertBackend:()=>ensureBackend(s),dateProbe,batchProduction:command==='browser-reconciliation-batch-production',batchReadOnly:command==='browser-reconciliation-batch-readonly',previewReal:command==='browser-reconciliation-preview',applyReal:['browser-reconciliation-apply','browser-reconciliation-apply-resume','browser-reconciliation-apply-corrected','browser-reconciliation-undo'].includes(command),applyResume:command==='browser-reconciliation-apply-resume',applyCorrected:command==='browser-reconciliation-apply-corrected',undoReal:command==='browser-reconciliation-undo',raw:['browser-reconciliation-apply','browser-reconciliation-undo'].includes(command)?rawAuditClient(token):undefined});
    return;
  }
  if(command==='status-order'){
    await check(api);
    let result;
    try { result=await probeStatusOrder(api); }
    finally { await check(api); }
    console.log('PASS: Existing M0.3 financial fixture unchanged');
    if(result.passed!==result.results.length)process.exitCode=1;
    return;
  }
  if(command==='asset-fields'){
    await check(api);
    const result=await probeAssetContract(api);
    await check(api);
    console.log('PASS: Existing M0.3 fixture unchanged by asset contract checks');
    if(result.passed!==result.results.length){console.log('REVIEW: Some asset contract checks require interpretation before implementation.');process.exitCode=1;}
    else console.log('PASS: M1.1 ASSET CONTRACT CHECKS');
    return;
  }
  if(command==='liability-fields'){
    await check(api);
    const result=await probeLiabilityContract(api);
    await check(api);
    console.log('PASS: Existing M0.3 fixture unchanged by liability contract checks');
    if(result.passed!==result.results.length){console.log('REVIEW: Some liability contract checks require interpretation before implementation.');process.exitCode=1;}
    else console.log('PASS: M1.2 LIABILITY CONTRACT CHECKS');
    return;
  }
  // retry is permitted only on the already-owned disposable instance. seed() refuses
  // any pre-existing transactions or fixture accounts before making a write.
  if(s.phase==='new'||command==='retry'){s.phase='seeding';save(s);await seed(api);}
  await check(api);s.phase='seeded';save(s);console.log('PASS: REAL FIREFLY HARNESS SMOKE CHECKS');
}
main().catch(e=>{console.error(command==='edit-preservation'?'P3 stopped:':['audit-contract','balance-definitions','transaction-references','foreign-amounts','transaction-links','transaction-search','bulk-transactions'].includes(command)?'Audit stopped:':['reconciliation-batch-final-safety-fixture','reconciliation-batch-final-safety-live','reconciliation-batch-compatibility-minimal-wire','reconciliation-batch-compatibility-mixed-php-live','reconciliation-batch-compatibility-mixed-php-fixture','reconciliation-batch-compatibility-mixed-usd','reconciliation-batch-compatibility-remaining','reconciliation-batch-compatibility-diagnostic','reconciliation-batch-compatibility-live','reconciliation-batch-compatibility','reconciliation-batch-apply-undo','reconciliation-batch-fixture','reconciliation-batch-read','reconciliation-confirm-diagnostic','reconciliation-apply-diagnostic','browser-reconciliation-apply-corrected','browser-reconciliation-apply-resume','browser-reconciliation-apply','browser-reconciliation-undo','browser-reconciliation-batch-production','browser-reconciliation-batch-readonly','browser-reconciliation-preview','browser-accounts','browser-readback'].includes(command)?'Account browser verification stopped:':command==='liability-fields'?'M1.2 stopped:':command==='status-order'?'M1.4 stopped:':command==='asset-fields'?'M1.1 stopped:':'M0.3 stopped:',e.message);process.exitCode=1;});
