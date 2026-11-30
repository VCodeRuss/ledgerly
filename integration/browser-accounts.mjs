// Real-backend browser runner. Called only after harness ownership and identity checks.
import { cp, lstat, mkdtemp, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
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
export async function runAccountBrowser({token,api,email,assertBackend,dateProbe=false}){
  const npm=process.env.npm_execpath;
  if(!npm)throw Error('Use npm run --prefix e2e test:accounts from the source root.');
  const cli=join(e2e,'node_modules','@playwright','test','cli.js');
  try{await access(cli);}catch{throw Error('Playwright missing. Run npm ci --prefix e2e and npm run --prefix e2e install:browser.');}
  const stage=await mkdtemp(join(tmpdir(),'ledgerly-real-e2e-'));
  let app,job,interrupted=false;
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
    if(!dateProbe){
      await run('ESLint',[npm,'--prefix',stage,'run','lint']);
      await run('Type checking',[npm,'--prefix',stage,'run','typecheck']);
      await run('Targeted account and transaction regression tests',[npm,'--prefix',stage,'run','test','--','tests/accounts.test.ts','tests/liability-accounts.test.ts','tests/transaction-editor.test.ts','tests/no-float-money.test.ts']);
      await run('User-facing copy check',[npm,'--prefix',stage,'run','check:copy']);
    }else console.log('Date probe only: full application checks deferred to the release regression.');
    await run('Production build',[npm,'--prefix',stage,'run','build']);
    // Recheck ownership and token immediately before starting the managed test app.
    assertBackend();await verifyIdentity(api,email);await check(api);
    const anchors=await browserFixtureAnchors(api);
    if(interrupted)throw Error('Cancelled');
    app=launch([join(stage,'node_modules','next','dist','bin','next'),'start','--hostname','127.0.0.1','--port',String(p)],stage,{...env,FIREFLY_TOKEN:token});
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
    console.log(`Temporary test app: ${origin}; synthetic run: ${runId}`);
    const browserEnv={...env,PARITY_BROWSER_ORIGIN:origin,PARITY_BROWSER_RUN:runId,PARITY_BROWSER_EMAIL:email,PARITY_BROWSER_ANCHORS:JSON.stringify(anchors),PARITY_DATE_PROBE:dateProbe?'1':'0'};
    let failure;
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
    await stop(job);await stop(app);
    await rm(stage,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
}
