import { spawnSync } from 'node:child_process';
import { randomBytes, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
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
async function main(){
  if(!['up','check','retry','asset-fields','liability-fields','status-order','browser-accounts','browser-readback','audit-contract','balance-definitions','transaction-references','foreign-amounts','transaction-links','transaction-search','bulk-transactions','edit-preservation','down'].includes(command)||(command==='browser-readback'?process.argv.length!==4||!/^[a-f0-9]{12}$/.test(process.argv[3]):!dateProbe&&process.argv.length!==3)){console.log('Usage: node integration/harness.mjs up | check | retry | asset-fields | liability-fields | status-order | browser-accounts [--date-probe] | browser-readback <run-id> | audit-contract | balance-definitions | transaction-references | foreign-amounts | transaction-links | transaction-search | bulk-transactions | edit-preservation | down');process.exitCode=2;return;}
  if(createHash('sha256').update(readFileSync(compose,'utf8').replace(/\r\n/g,'\n')).digest('hex')!==expectedComposeHash)throw new Error('Harness Compose file changed; refusing to run');
  let s=load();
  if(!s&&command==='down'){console.log('No recorded test run; nothing removed.');return;}
  if(!s&&['check','retry','asset-fields','liability-fields','status-order','browser-accounts','browser-readback','audit-contract','balance-definitions','transaction-references','foreign-amounts','transaction-links','transaction-search','bulk-transactions','edit-preservation'].includes(command))throw new Error('No test run; start with up');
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
  if(['check','asset-fields','liability-fields','status-order','browser-accounts','browser-readback','audit-contract','balance-definitions','transaction-references','foreign-amounts','transaction-links','transaction-search','bulk-transactions','edit-preservation'].includes(command)&&s.phase!=='seeded')throw new Error('Fixture not completed; use up or recreate after partial seed');
  if(command==='retry'&&s.phase!=='seeding')throw new Error('Retry is only for an interrupted seed before fixture records exist');
  if(['check','retry','asset-fields','liability-fields','status-order','browser-accounts','browser-readback','audit-contract','balance-definitions','transaction-references','foreign-amounts','transaction-links','transaction-search','bulk-transactions','edit-preservation'].includes(command))ensureBackend(s);
  await waitReady(s);
  console.log(`Open ${BASE} in a separate Chrome Incognito window.\nUse ONLY this synthetic account: ${s.email}`);
  if(s.phase==='new')console.log('Register this address with a new test password, skip onboarding balances (or use zero), then create a Personal Access Token under Profile > Remote access and tokens. Do not paste any personal or development token.');
  else console.log('Use an existing token for the above disposable account, or create a new one locally.');
  const token=await tokenPrompt();if(!token)throw new Error('No token supplied');
  ensureBackend(s);
  const api=apiClient(token);await verifyIdentity(api,s.email);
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
  if(command==='browser-accounts'){
    await runAccountBrowser({token,api,email:s.email,assertBackend:()=>ensureBackend(s),dateProbe});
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
main().catch(e=>{console.error(command==='edit-preservation'?'P3 stopped:':['audit-contract','balance-definitions','transaction-references','foreign-amounts','transaction-links','transaction-search','bulk-transactions'].includes(command)?'Audit stopped:':['browser-accounts','browser-readback'].includes(command)?'Account browser verification stopped:':command==='liability-fields'?'M1.2 stopped:':command==='status-order'?'M1.4 stopped:':command==='asset-fields'?'M1.1 stopped:':'M0.3 stopped:',e.message);process.exitCode=1;});
