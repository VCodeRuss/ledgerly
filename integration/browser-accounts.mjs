// Real-backend browser runner. Called only after harness ownership and identity checks.
import { cp, lstat, mkdtemp, rm, access, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import {beginUndoRun,requireUndoApproval} from './reconciliation-undo-real.mjs';
import {beginApplyRun,applyEnvironment,requireLiveApproval} from './reconciliation-apply-real.mjs';
import {resumeApplyRun,requireResumeApproval} from './reconciliation-apply-resume.mjs';
import {correctedApplyRun,requireCorrectedApproval} from './reconciliation-apply-corrected.mjs';
import {previewSnapshot,snapshotHash,startPreviewRelay} from './reconciliation-preview-real.mjs';
import {beginProductionBrowser,requireProductionBrowserApproval} from './reconciliation-batch-browser-production.mjs';
import {beginBatchBrowserReadOnly} from './reconciliation-batch-browser-readonly.mjs';
import { PORT, check, verifyIdentity, all, money } from './seed.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const e2e = join(root,'e2e');
const inputs = ['app','components','lib','mocks','tests','scripts/check-user-copy.mjs','package.json','package-lock.json','next.config.ts','tsconfig.json','postcss.config.mjs','proxy.ts','eslint.config.mjs','vitest.config.mts'];
// Compare the final browser-written ledger directly to the engine, independently of the UI/proxy.
export async function verifyBrowserFixture(api,runId){
  assert.match(runId,/^[a-f0-9]{12}$/);
  const prefix=`Parity browser ${runId} `;
  const expected={ 'asset renamed':'1000','debit cash':'1075','debit liability':'-75','credit cash':'925','credit liability':'75' };
  const rows=(await all(api,'accounts')).filter(a=>a.attributes.name.startsWith(prefix));
  // M1.4 adds four status and four ordering accounts; M1.5 adds one liability.
  // Validate the exact inventory, not just the count, before the original money checks.
  const expectedNames=[...Object.keys(expected),'status asset','status expense','status revenue','status liability','order asset A','order asset B','order liability A','order liability B','historical liability'];
  assert.equal(rows.length,expectedNames.length,'Expected exactly fourteen browser-created accounts');
  assert.deepEqual(rows.map(a=>a.attributes.name.slice(prefix.length)).sort(),expectedNames.sort(),'Unexpected, missing or duplicate browser account names');
  const ids={};
  for(const [suffix,amount] of Object.entries(expected)){
    const matches=rows.filter(a=>a.attributes.name===prefix+suffix);assert.equal(matches.length,1,'Expected one browser account');
    const id=matches[0].id;assert.match(id,/^\d+$/);ids[suffix]=id;
    const a=(await api(`accounts/${id}?date=2025-01-31`)).data.attributes;
    assert.equal(a.currency_code,'PHP');assert.equal(a.include_net_worth,false);money(a.current_balance,amount,suffix);
    if(suffix.endsWith('liability'))money(a.debt_amount,'75',suffix+' debt amount');
  }
  const groups=await all(api,'transactions');
  const entries=groups.flatMap(g=>g.attributes.transactions).filter(t=>typeof t.description==='string'&&t.description.startsWith(prefix)&&/ movement [12]$/.test(t.description));
  assert.equal(entries.length,4,'Expected exactly four unique browser movements');
  for(const [direction,leg,type,source,destination,amount] of [
    ['debit',1,'deposit','debit liability','debit cash','100'],['debit',2,'withdrawal','debit cash','debit liability','25'],
    ['credit',1,'withdrawal','credit cash','credit liability','100'],['credit',2,'deposit','credit liability','credit cash','25']
  ]){
    const matches=entries.filter(t=>t.description===`${prefix}${direction} movement ${leg}`);assert.equal(matches.length,1,'Duplicate or missing browser movement');
    const t=matches[0];assert.equal(t.type,type);assert.equal(t.currency_code,'PHP');assert.equal(t.source_id,ids[source]);assert.equal(t.destination_id,ids[destination]);money(t.amount,amount,'Browser movement amount');
  }
}
export async function verifyCounterpartyFixture(api,runId){
  assert.match(runId,/^[a-f0-9]{12}$/);
  const prefix=`Parity counterparties ${runId} `;
  const accounts=(await all(api,'accounts')).filter(a=>a.attributes.name.startsWith(prefix));
  assert.equal(accounts.length,3,'Expected three counterparty test accounts');
  const find=suffix=>{const found=accounts.filter(a=>a.attributes.name===prefix+suffix);assert.equal(found.length,1,`Expected one ${suffix}`);return found[0];};
  const cash=find('cash'),expense=find('expense renamed'),revenue=find('revenue renamed');
  for(const [a,type] of [[expense,'expense'],[revenue,'revenue']]){assert.equal(a.attributes.type,type);assert.equal(a.attributes.notes,'Updated counterparty note');}
  const a=(await api(`accounts/${cash.id}?date=2025-01-31`)).data.attributes;money(a.current_balance,'1000','Counterparty cash');
  const entries=(await all(api,'transactions')).flatMap(g=>g.attributes.transactions).filter(t=>typeof t.description==='string'&&t.description.startsWith(prefix)&&/ (early|late)$/.test(t.description));
  assert.equal(entries.length,4,'Expected four unique counterparty transactions');
  for(const [type,counterparty] of [['expense',expense],['revenue',revenue]])for(const [suffix,day,amount] of [['early','2025-01-02','12.34'],['late','2025-01-03','23.45']]){
    const found=entries.filter(t=>t.description===prefix+type+' '+suffix);assert.equal(found.length,1);const t=found[0];
    assert.equal(t.date.slice(0,10),day);assert.equal(t.type,type==='expense'?'withdrawal':'deposit');assert.equal(t.source_id,type==='expense'?cash.id:counterparty.id);assert.equal(t.destination_id,type==='expense'?counterparty.id:cash.id);assert.equal(t.currency_code,'PHP');money(t.amount,amount,'Counterparty amount');
  }
}
// Verify the browser proxy against the same disposable fixture already checked by the
// parent. Version and exact email are verified directly with the disposable PAT,
// never through browser-only proxy permissions or browser environment variables.
export const browserAnchorDate='2025-01-31';
export async function browserFixtureAnchors(api){
  const rows=await all(api,'accounts');
  return [['PHP','1249.00'],['USD','52.00']].map(([currency,balance])=>{
    const name=`Parity M03 ${currency}`;
    const matches=rows.filter(a=>a.attributes.name===name);
    assert.equal(matches.length,1,'Expected one disposable browser anchor account');
    const id=matches[0].id;assert.match(id,/^[0-9]+$/);
    return {id,name,currency,balance};
  });
}
export function matchesBrowserFixture(data,anchor){
  try{
    const a=data?.attributes;
    if(data?.id!==anchor.id||a?.name!==anchor.name||a?.type!=='asset'||a?.currency_code!==anchor.currency||a?.current_balance_date?.slice(0,10)!==browserAnchorDate)return false;
    money(a.current_balance,anchor.balance,'Disposable browser anchor balance');
    return true;
  }catch{return false;}
}
const excluded = /^(?:\.env.*|\.git|\.npmrc|node_modules|\.next|db_data|uploads|next_cache|local-volumes|backups|seed\.mjs)$/i;
export function browserEnvironment(source,origin) {
  const env={...source};
  for(const key of Object.keys(env)) if(/^(FIREFLY_|LEDGERLY_|E2E_|PARITY_|DEMO(?:_|$)|DATA_IMPORTER_|COMPOSE_|DOCKER_HOST$|DOCKER_CONTEXT$|NODE_ENV$|NODE_OPTIONS$|NODE_USE_ENV_PROXY$|DEBUG$|PWDEBUG$|HTTP_PROXY$|HTTPS_PROXY$|ALL_PROXY$|NEXT_PUBLIC_|NPM_CONFIG_.*(?:TOKEN|AUTH))/i.test(key))delete env[key];
  return {...env,NEXT_TELEMETRY_DISABLED:'1',LEDGERLY_STANDALONE:'0',FIREFLY_TOKEN:'',FIREFLY_URL:`http://127.0.0.1:${PORT}`,FIREFLY_PUBLIC_URL:`http://127.0.0.1:${PORT}`,LEDGERLY_ORIGIN:origin,LEDGERLY_SESSION_SECRET:randomBytes(32).toString('hex'),DATA_IMPORTER_URL:'',DEMO:'0',DEMO_TRANSACTION_STRESS:'0'};
}
async function freePort(){
  const server=createServer();await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const p=server.address().port;await new Promise(resolve=>server.close(resolve));return p;
}
function launch(args,cwd,env){
  const child=spawn(process.execPath,args,{cwd,env,stdio:'inherit',windowsHide:true});
  // Register listeners synchronously so short-lived child exits cannot be missed.
  const done=new Promise(resolve=>{child.once('error',()=>resolve(1));child.once('close',code=>resolve(code??1));});
  return {child,done};
}
async function stop(p){if(!p)return;if(p.child.exitCode===null&&p.child.signalCode===null)p.child.kill();await p.done;}
export async function runAccountBrowser({token,api,email,assertBackend,dateProbe=false,previewReal=false,applyReal=false,applyResume=false,applyCorrected=false,undoReal=false,batchReadOnly=false,batchProduction=false,raw}){
  if(batchProduction)requireProductionBrowserApproval(process.env,email);
  if(batchReadOnly||batchProduction){assert.ok(!(batchReadOnly&&batchProduction)&&!dateProbe&&!previewReal&&!applyReal&&!undoReal&&!applyResume&&!applyCorrected&&raw===undefined);assert.equal(email,'parity-b72db7be9a051345@example.com');}
  if(undoReal){assert.equal(applyReal,true);assert.ok(!applyCorrected&&!applyResume);requireUndoApproval(process.env,email);}
  else if(applyCorrected){assert.equal(applyReal,true);requireCorrectedApproval(process.env,email);assert.equal(raw,undefined);}
  else if(applyResume){assert.equal(applyReal,true);requireResumeApproval(process.env,email);assert.equal(raw,undefined);}
  else if(applyReal)requireLiveApproval(process.env,email);
  const npm=process.env.npm_execpath;
  if(!npm)throw Error('Use npm run --prefix e2e test:accounts from the source root.');
  const cli=join(e2e,'node_modules','@playwright','test','cli.js');
  try{await access(cli);}catch{throw Error('Playwright missing. Run npm ci --prefix e2e and npm run --prefix e2e install:browser.');}
  if(previewReal){assert.equal(email,'parity-b72db7be9a051345@example.com');assertBackend();await verifyIdentity(api,email);await previewSnapshot(api);console.log('PASS: Recorded statement cases matched before build');}
  const stage=await mkdtemp(join(tmpdir(),'ledgerly-real-e2e-'));
  let app,job,relay,applyRun,batchRun,batchFinalized=false,applyFinalized=false,interrupted=false;
  const interrupt=()=>{interrupted=true;job?.child.kill();app?.child.kill();};
  process.once('SIGINT',interrupt);process.once('SIGTERM',interrupt);
  const p=await freePort(),origin=`http://127.0.0.1:${p}`,env=browserEnvironment(process.env,origin);
  const runId=randomBytes(6).toString('hex');
  async function run(label,args,cwd=stage,settings=env){
    if(interrupted)throw Error('Cancelled');
    console.log(`\n=== ${label} ===`);job=launch(args,cwd,settings);const code=await job.done;job=undefined;
    if(code!==0||interrupted)throw Error(`${label} failed (exit ${code}). Subsequent checks not run.`);
    console.log(`PASS: ${label}`);
  }
  try{
    for(const name of inputs)await cp(join(root,name),join(stage,name),{recursive:true,filter:async src=>!excluded.test(basename(src))&&!(await lstat(src)).isSymbolicLink()&&!/\.(?:pem|key|sql|dump|sqlite\w*|log|zip|tsbuildinfo)$/i.test(src)});
    await run('Locked dependency install',[npm,'--prefix',stage,'ci','--no-audit','--no-fund']);
    if(!dateProbe&&!previewReal&&!applyReal&&!batchReadOnly&&!batchProduction){
      await run('ESLint',[npm,'--prefix',stage,'run','lint']);
      await run('Type checking',[npm,'--prefix',stage,'run','typecheck']);
      await run('Targeted account and transaction regression tests',[npm,'--prefix',stage,'run','test','--','tests/accounts.test.ts','tests/liability-accounts.test.ts','tests/transaction-editor.test.ts','tests/no-float-money.test.ts']);
      await run('User-facing copy check',[npm,'--prefix',stage,'run','check:copy']);
    }else console.log('Targeted probe: earlier application checks are not repeated.');
    await run('Production build',[npm,'--prefix',stage,'run','build']);
    // Recheck ownership and token immediately before starting the managed test app.
    assertBackend();await verifyIdentity(api,email);await check(api);
    const anchors=await browserFixtureAnchors(api);
    const before=previewReal?await previewSnapshot(api):null;
    if(previewReal)relay=await startPreviewRelay(api);
    if(applyReal){if(interrupted)throw Error('Cancelled');applyRun=await (undoReal?beginUndoRun:applyCorrected?correctedApplyRun:applyResume?resumeApplyRun:beginApplyRun)({api,raw,secret:env.LEDGERLY_SESSION_SECRET,token,guard:async()=>{if(interrupted)throw Error('Cancelled');assertBackend();await verifyIdentity(api,email);},readGuard:async()=>{assertBackend();await verifyIdentity(api,email);},email,run:runId,directory:join(root,'integration','.local')});}
    if(interrupted)throw Error('Cancelled');
    async function startOwnedApp(extra={}){
      app=launch([join(stage,'node_modules','next','dist','bin','next'),'start','--hostname','127.0.0.1','--port',String(p)],stage,{...env,FIREFLY_TOKEN:previewReal?relay.credential:token,...(previewReal?{FIREFLY_URL:relay.url}:{}),...(applyReal?applyEnvironment(applyRun.scope,applyRun.journalDir):{}),...extra});
      const deadline=Date.now()+60000;let ready=false,last='no response';
      while(Date.now()<deadline&&!interrupted&&app.child.exitCode===null&&app.child.signalCode===null){
        try{
          let matched=true;
          for(const anchor of anchors){
            const res=await fetch(`${origin}/api/ff/v1/accounts/${anchor.id}?date=${browserAnchorDate}`,{redirect:'manual',signal:AbortSignal.timeout(2000)});
            if(!res.ok){last=`HTTP ${res.status}`;matched=false;break;}
            if(!matchesBrowserFixture((await res.json())?.data,anchor)){last='fixture mismatch';matched=false;break;}
          }
          if(matched){ready=true;break;}
        }catch{last='request failed';/* wait only for the owned process */}
        await new Promise(r=>setTimeout(r,400));
      }
      if(!ready)throw Error(`Temporary Ledgerly did not confirm the disposable fixture (${last}). Browser tests not run.`);
      console.log('PASS: Temporary Ledgerly proxy matches the disposable PHP and USD fixture accounts');
    }
    if(batchReadOnly)batchRun=await beginBatchBrowserReadOnly({api,guard:async()=>{assertBackend();await verifyIdentity(api,email);},email,directory:join(root,'integration','.local'),stage,run:runId});
    if(batchProduction)batchRun=await beginProductionBrowser({api,token,guard:async()=>{assertBackend();await verifyIdentity(api,email);},email,directory:join(root,'integration','.local'),run:runId,provision:settings=>run('Provision fresh private acceptance store',[join(root,'scripts','provision-reconciliation-store.mjs')],stage,{...env,...settings})});
    await startOwnedApp(batchRun?.settings);
    console.log(`Temporary test app: ${origin}; synthetic run: ${runId}`);
    const browserEnv={...env,PARITY_BROWSER_ORIGIN:origin,PARITY_BROWSER_RUN:applyReal?applyRun.scope.run:runId,PARITY_BROWSER_EMAIL:email,PARITY_BROWSER_ANCHORS:JSON.stringify(anchors),PARITY_DATE_PROBE:dateProbe?'1':'0'};
    let failure;
    if(undoReal||batchReadOnly||batchProduction)delete browserEnv.LEDGERLY_SESSION_SECRET;
    if(batchProduction){
      try{
        const browserPhase=phase=>run(`Disposable production browser ${phase}`,[cli,'test','--config','playwright.reconciliation-batch-production.config.mjs'],e2e,{...browserEnv,PARITY_BATCH_PRODUCTION:'1',PARITY_BATCH_PHASE:phase});
        await browserPhase('apply');await stop(app);app=undefined;await batchRun.verifyApply();
        await startOwnedApp(batchRun.settings);await batchRun.restarted();await browserPhase('undo');
      }catch(e){failure=e;}
      await stop(app);app=undefined;batchFinalized=true;await batchRun.finish(!failure);console.log('PASS: M3.5d PRODUCTION BROWSER APPLY AND UNDO');return;
    }
    if(batchReadOnly){
      try{await run('Disposable batch browser read-only verification',[cli,'test','--config','playwright.reconciliation-batch-readonly.config.mjs'],e2e,{...browserEnv,PARITY_BATCH_READONLY:'1'});}catch(e){failure=e;}
      await stop(app);app=undefined;batchFinalized=true;await batchRun.finish(!failure);console.log('PASS: M3.5d BATCH BROWSER READ-ONLY');return;
    }
    if(applyReal){
      assertBackend();await verifyIdentity(api,email);await check(api);
      try{await run('Disposable guarded apply and recovery',[cli,'test','--config','playwright.reconciliation-apply.config.mjs'],e2e,{...browserEnv,PARITY_APPLY_REAL:'1',PARITY_APPLY_SCOPE:JSON.stringify(applyRun.scope)});}catch(e){failure=e;}
      await stop(app);app=undefined;
      if(undoReal){
        if(failure)throw Error('Apply browser failed; no undo authorized.');
        const digest=await applyRun.approveUndo();
        assertBackend();await verifyIdentity(api,email);
        await startOwnedApp({LEDGERLY_RECONCILIATION_UNDO_DISPOSABLE:'1',LEDGERLY_RECONCILIATION_APPLY_SHA256:digest});
        try{await run('Disposable recorded undo and recovery',[cli,'test','--config','playwright.reconciliation-undo.config.mjs'],e2e,{...browserEnv,PARITY_UNDO_REAL:'1',PARITY_APPLY_SCOPE:JSON.stringify(applyRun.scope)});}catch(e){failure=e;}
        await stop(app);app=undefined;applyFinalized=true;
        await applyRun.finish(!failure);console.log('PASS: M3.3b DISPOSABLE APPLY AND UNDO');return;
      }
      applyFinalized=true;
      await applyRun.finish(!failure);console.log('PASS: M3.2 DISPOSABLE GUARDED APPLY');return;
    }
    if(previewReal){
      try{await run('Real Firefly read-only preview tests',[cli,'test','--config','playwright.reconciliation-real.config.mjs'],e2e,{...browserEnv,PARITY_PREVIEW_REAL:'1'});}catch(e){failure=e;}
      await stop(app);app=undefined;
      const report={kind:'M3.1e.2 read-only preview',run:runId,version:'6.7.8',browserPassed:!failure,relay:{...relay.stats},beforeHash:snapshotHash(before),afterHash:null,fixturePreserved:false,before,after:null};
      try{assertBackend();await verifyIdentity(api,email);await check(api);const after=await previewSnapshot(api);report.after=after;report.afterHash=snapshotHash(after);assert.deepEqual(after,before,'Recorded statement data changed');assert.equal(report.beforeHash,report.afterHash,'Snapshot digest mismatch');report.fixturePreserved=true;assert.equal(relay.stats.blocked,0,'Relay blocked unexpected request');assert.ok(relay.stats.reads>0,'No real API reads');}catch(e){console.log('FAIL: Post-browser direct read-back or relay check.');failure??=e;}
      report.passed=!failure;
      const reportPath=join(root,'integration','.local',`M3.1-real-preview-${runId}.json`);
      await writeFile(reportPath,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
      console.log(`Sanitized evidence: ${reportPath}`);
      if(failure)throw Error('Real preview gate failed; preserve the evidence and terminal output.');
      console.log('PASS: REAL READ-ONLY RECONCILIATION PREVIEW');return;
    }
    try{await run(dateProbe?'Transactions From/To probe':'Real Firefly account browser tests',[cli,'test','--config','playwright.accounts.config.mjs',...(dateProbe?['--grep','Release I1 Transactions date filter']:[])],e2e,browserEnv);}catch(e){failure=e;}
    // Even a failing browser test must not silently skip the original fixture check.
    assertBackend();await verifyIdentity(api,email);await check(api);
    console.log('PASS: Original M0.3 fixture preserved');
    if(failure)throw failure;
    if(dateProbe){console.log('PASS: Release I1 Transactions date filter (read-only probe; no account scenarios rerun)');return;}
    await verifyBrowserFixture(api,runId);
    console.log('PASS: Direct Firefly read-back: fourteen expected browser accounts, five account balances and four unique transaction amounts');
    await verifyCounterpartyFixture(api,runId);
    console.log('PASS: Direct Firefly read-back: counterparty metadata, four entries and unchanged cash');
    console.log('PASS: ACCOUNT BROWSER VERIFICATION (M1.1–M1.5)');
  }finally{
    process.removeListener('SIGINT',interrupt);process.removeListener('SIGTERM',interrupt);
    await stop(job);await stop(app);if(relay)await relay.close();
    try{if(batchRun&&!batchFinalized)await batchRun.finish(false);if(applyRun&&!applyFinalized)await applyRun.finish(false);}finally{await rm(stage,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
  }
}
