// Native v6.7.8 UI observation, not a production API client.
// Selectors checked against upstream routes/web.php, auth/login.blade.php,
// accounts/reconcile/{index,transactions,overview}.blade.php and reconcile.js.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { BASE, cents } from './seed.mjs';

const requireE2e=createRequire(new URL('../e2e/package.json',import.meta.url));
const numericId=/^[1-9]\d*$/;
const datePattern=/^\d{4}-\d{2}-\d{2}$/;
const compact=day=>day.replaceAll('-','');
export function nativePaths(accountId,statement){
  assert.match(accountId,numericId);assert.match(statement.start,datePattern);assert.match(statement.end,datePattern);
  const prefix=`/accounts/reconcile/${accountId}`;
  return {index:`${prefix}/index/${statement.start}/${statement.end}`,submit:`${prefix}/submit/${compact(statement.start)}/${compact(statement.end)}`};
}
export function sameOrigin(url){try{return new URL(url).origin===BASE;}catch{return false;}}
function one(params,key,value){return params.getAll(key).length===1&&params.get(key)===value;}
function amount(params,key,value){try{return params.getAll(key).length===1&&cents(params.get(key))===cents(value);}catch{return false;}}
export function allowedCorrection(body,expected){
  if(typeof body!=='string'||body.length>16000)return false;
  const p=new URLSearchParams(body);
  let exact,usd;try{const {currency,balance,target}=expected.statement;usd=currency==='USD';exact=cents(target)===cents(balance);if(usd?(cents(balance)!==2000n||cents(target)!==2200n):(currency!=='PHP'||cents(balance)!==10000n||![9000n,10000n,11000n].includes(cents(target))))return false;}catch{return false;}
  const partial=expected.splitSibling!==undefined;
  if(partial&&(!exact||!numericId.test(expected.splitSibling?.journalId??'')||expected.splitSibling.journalId===expected.journalId))return false;
  // The pinned native template sets hidden end to start; controller uses route dates.
  // Never fix or manufacture that field in this observational test.
  return [...p.keys()].every(k=>['_token','start','end','startBalance','endBalance','journals[]','difference','reconcile'].includes(k))&&
    p.getAll('_token').length===1&&!!p.get('_token')&&one(p,'start',expected.statement.start)&&
    p.getAll('end').length===1&&[expected.statement.start,expected.statement.end].includes(p.get('end'))&&
    amount(p,'startBalance','0.00')&&amount(p,'endBalance',expected.statement.target)&&
    amount(p,'difference',partial?'-40.00':usd?'-2.00':exact?'0.00':cents(expected.statement.target)===9000n?'10.00':'-10.00')&&one(p,'journals[]',expected.journalId)&&one(p,'reconcile',exact?'nothing':'create');
}
export function browserRequestGate(email){
  assert.match(email,/^parity-[a-f0-9]{16}@example\.com$/);
  let loginSent=false,expected=null,submitSent=false,blockedMutation=false;
  return {
    arm(value){assert.ok(!expected&&!submitSent,'Native submission already armed');assert.match(value.journalId,numericId);expected=value;},
    get submitted(){return submitSent;},get blockedMutation(){return blockedMutation;},
    allow({url,method,body}){
      if(!sameOrigin(url))return false;
      const u=new URL(url);
      if(method==='GET'||method==='HEAD')return !u.pathname.startsWith('/api/');
      if(method==='POST'&&u.pathname==='/login'&&!u.search&&!loginSent&&!expected&&typeof body==='string'&&one(new URLSearchParams(body),'email',email)){loginSent=true;return true;}
      if(method==='POST'&&expected&&!submitSent&&!blockedMutation&&u.pathname===nativePaths(expected.native.id,expected.statement).submit&&!u.search&&allowedCorrection(body,expected)){submitSent=true;return true;}
      blockedMutation=true;return false;
    }
  };
}
export function loadChromium(){
  // Prevent inherited Playwright diagnostics from logging local credential inputs.
  for(const key of ['DEBUG','DEBUG_FILE','PWDEBUG','PLAYWRIGHT_DEBUG'])delete process.env[key];
  try{return requireE2e('@playwright/test').chromium;}catch{throw new Error('Playwright missing: run npm ci --prefix e2e and npm run --prefix e2e install:browser');}
}
export async function openNativeBrowser({chromium=loadChromium(),email,password,guard,log,artifactDir}){
  const gate=browserRequestGate(email);
  let browser,context,page;
  const originCheck=()=>assert.ok(sameOrigin(page.url()),'Unexpected browser origin');
  async function capture(label){
    originCheck();
    // No login screenshots, trace, video, DOM dump or request/response bodies.
    const file=join(artifactDir,`${label}.png`);
    await page.screenshot({path:file,fullPage:true,timeout:10000});log(`BROWSER SCREENSHOT ${label}.png`);
  }
  async function unique(selector){const l=page.locator(selector);await l.waitFor({state:'visible'});assert.equal(await l.count(),1,'Ambiguous native control');return l;}
  try{
    await guard();
    browser=await chromium.launch({headless:true,args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost']});
    context=await browser.newContext({viewport:{width:1280,height:900},locale:'en-US',timezoneId:'Asia/Manila',serviceWorkers:'block',acceptDownloads:false});
    await context.route('**/*',async route=>{const r=route.request();if(gate.allow({url:r.url(),method:r.method(),body:r.postData()}))await route.continue();else await route.abort();});
    if(typeof context.routeWebSocket==='function')await context.routeWebSocket('**/*',ws=>ws.close());
    page=await context.newPage();page.setDefaultTimeout(12000);page.setDefaultNavigationTimeout(20000);
    page.on('dialog',d=>{void d.dismiss().catch(()=>{});});
    await page.goto(`${BASE}/login`,{waitUntil:'domcontentloaded'});originCheck();
    assert.equal(new URL(page.url()).pathname,'/login','Expected fresh native login');
    const login=await unique('form[method="post"]');
    assert.equal(await login.evaluate(f=>f.action),`${BASE}/login`,'Unexpected login target');
    await (await unique('input[name="email"]')).fill(email);
    await (await unique('input[name="password"][type="password"]')).fill(password);
    await (await unique('form button[type="submit"]')).click();
    await page.waitForURL(u=>u.origin===BASE&&['/','/home'].includes(u.pathname),{timeout:20000});
    assert.ok(!gate.blockedMutation,'Unexpected native login mutation');
    log('BROWSER LOGIN: native login succeeded; synthetic account will be checked against REST-created identity before submission');
    password='';
    await mkdir(artifactDir,{recursive:false,mode:0o700});
    return {
      async close(){await browser.close();},
      async reconcile({native,statement,journalId,description,splitSibling}){
        let stage='navigate';
        try{
          const paths=nativePaths(native.id,statement);assert.match(journalId,numericId);
          await guard();await page.goto(BASE+paths.index,{waitUntil:'domcontentloaded'});originCheck();
          assert.equal(new URL(page.url()).pathname,paths.index,'Unexpected native reconciliation URL');
          assert.ok((await page.locator('body').innerText()).includes(native.name),'Synthetic account not visible');
          log('NATIVE URL '+BASE+paths.index);
          const field=async(name)=>unique(`input[name="${name}"]`);
          const start=await field('start_date'),end=await field('end_date'),opening=await field('start_balance'),ending=await field('end_balance');
          assert.equal(await start.inputValue(),statement.start);assert.equal(await end.inputValue(),statement.end);
          assert.equal(cents(await opening.inputValue()),0n);assert.equal(cents(await ending.inputValue()),cents(statement.balance));
          await capture('01-native-statement');
          stage='select journal';
          await ending.fill(statement.target);await ending.press('Tab');
          await (await unique('.start_reconcile')).click();
          const checkbox=await unique(`#transactions_holder input.reconcile_checkbox[data-id="${journalId}"]`);
          const count=splitSibling?2:1;
          assert.equal(await page.locator('#transactions_holder tr[data-id]').count(),count,'Unexpected journal rows');
          assert.equal(await page.locator('#transactions_holder input.reconcile_checkbox').count(),count,'Unexpected selectable journals');
          assert.equal(await page.locator('#transactions_holder input.cleared').count(),0,'Unexpected cleared journals');
          assert.equal(await checkbox.getAttribute('data-inrange'),'true');
          assert.ok((await page.locator(`#transactions_holder tr[data-id="${journalId}"]`).innerText()).includes(description),'Synthetic journal description mismatch');
          let siblingBox;
          if(splitSibling){
            assert.match(splitSibling.journalId,numericId);assert.notEqual(splitSibling.journalId,journalId);
            siblingBox=await unique(`#transactions_holder input.reconcile_checkbox[data-id="${splitSibling.journalId}"]`);
            assert.equal(await siblingBox.getAttribute('data-inrange'),'true');
            assert.ok((await page.locator(`#transactions_holder tr[data-id="${splitSibling.journalId}"]`).innerText()).includes(splitSibling.description));
            assert.equal(cents(await siblingBox.inputValue()),4000n);
            assert.ok(!await siblingBox.isChecked(),'Sibling already selected');
          }
          assert.equal(cents(await checkbox.inputValue()),splitSibling?6000n:cents(statement.balance));
          assert.ok(!await checkbox.isChecked(),'Target already selected');
          await checkbox.check();assert.ok(await checkbox.isChecked());
          if(siblingBox)assert.ok(!await siblingBox.isChecked(),'Sibling unexpectedly selected');
          assert.equal(cents(await ending.inputValue()),cents(statement.target));
          await capture('02-native-selection');
          stage='confirm modal';await (await unique('.store_reconcile')).click();
          const form=await unique('#defaultModal form#income');
          assert.equal(await form.evaluate(f=>f.action),BASE+paths.submit,'Unexpected native correction form target');
          if(splitSibling){
            const radio=await unique('#defaultModal input[type="radio"][name="reconcile"][value="nothing"]');await radio.check();
          }else if(cents(statement.target)===cents(statement.balance)){
            const hidden=form.locator('input[type="hidden"][name="reconcile"][value="nothing"]');
            assert.equal(await hidden.count(),1,'Expected native exact-match hidden control');
            assert.equal(await form.locator('input[type="radio"][name="reconcile"]').count(),0,'Unexpected correction choice for exact match');
          }else{const radio=await unique('#defaultModal input[name="reconcile"][value="create"]');await radio.check();}
          const planned={native,statement,journalId,...(splitSibling?{splitSibling}:{})};
          // Validate form locally without printing CSRF or any other field values.
          const formBody=await form.evaluate(f=>new URLSearchParams(new FormData(f)).toString());
          assert.ok(allowedCorrection(formBody,planned),'Native overview does not match the single synthetic statement');
          await capture('03-native-confirmation');
          stage='submit once';await guard();gate.arm(planned);
          const submit=await unique('#defaultModal form#income button[type="submit"]');
          const [response]=await Promise.all([page.waitForResponse(r=>r.url()===BASE+paths.submit&&r.request().method()==='POST',{timeout:20000}),submit.click()]);
          assert.ok(gate.submitted&&!gate.blockedMutation,'Native submission not permitted or ambiguous');
          log(`BROWSER SUBMISSION: one native confirmation sent; HTTP ${response.status()}; REST read-back determines result`);
          assert.ok(response.status()>=200&&response.status()<400,'Native submission rejected');
          stage='post-submit';await page.waitForURL(u=>u.origin===BASE&&u.pathname===`/accounts/show/${native.id}`,{timeout:20000,waitUntil:'domcontentloaded'});originCheck();
          // Only capture an account-related page, never arbitrary dashboard/login/error content.
          const pathname=new URL(page.url()).pathname;
          if(pathname.startsWith(`/accounts/show/${native.id}/`)||pathname===`/accounts/show/${native.id}`||pathname===paths.index){log('NATIVE RESULT URL '+BASE+pathname);await capture('04-native-result');}
          return true;
        }catch{
          // Do not leak Playwright call logs, credentials, HTML, or request bodies.
          log(`BROWSER INCOMPLETE at ${stage}; submit sent=${gate.submitted}; no automatic retry. REST read-back follows.`);
          // Screenshots of the validated synthetic native page only, when available.
          try{if(sameOrigin(page.url())&&new URL(page.url()).pathname===nativePaths(native.id,statement).index&&(await page.locator('body').innerText()).includes(native.name))await capture('blocked-native-page');}catch{}
          return false;
        }
      }
    };
  }catch{await browser?.close().catch(()=>{});throw new Error('Native browser preflight/login failed; no synthetic fixture setup or reconciliation attempted. Check disposable password, Playwright installation and backend readiness.');}
}
