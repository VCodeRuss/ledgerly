import { test, expect } from '@playwright/test';
import { cents } from '../integration/seed.mjs';
import { browserAnchorDate, matchesBrowserFixture } from '../integration/browser-accounts.mjs';
const origin=process.env.PARITY_BROWSER_ORIGIN;
const prefix=`Parity browser ${process.env.PARITY_BROWSER_RUN} `;
const path='/api/ff/v1/';
const opening='2025-01-01', date='2025-01-02', asOf='2025-01-31';
const blank=v=>v===null||v===undefined||v==='';
const decimal=(actual,expected)=>expect(cents(actual).toString()).toBe(cents(expected).toString());
async function read(page,resource){
  const r=await page.request.get(`${origin}${path}${resource}`,{maxRedirects:0,timeout:15000});
  expect(r.status(),`Read ${resource}`).toBe(200);
  return (await r.json()).data;
}
async function account(page,id){return (await read(page,`accounts/${id}?date=${asOf}`)).attributes;}
async function detail(page,id,name){
  await page.goto(`${origin}/accounts/${id}`);
  await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
}
async function dialog(page,name){const d=page.getByRole('dialog',{name,exact:true});await expect(d).toBeVisible();return d;}
const field=(d,label)=>d.getByLabel(label,{exact:true});
// Native selects wrapped by a label can contribute their option text to getByLabel.
// Use the actual accessible combobox name (confirmed in the failure snapshots).
const select=(d,label)=>d.getByRole('combobox',{name:label,exact:true});
const definition=(page,label)=>page.locator('dl > div').filter({has:page.locator('dt').and(page.getByText(label,{exact:true}))}).locator('dd');
async function save(page,d,button,resource,method){
  console.log(`[accounts] ${button}`);
  const [res]=await Promise.all([
    page.waitForResponse(r=>r.url()===`${origin}${path}${resource}`&&r.request().method()===method,{timeout:30000}),
    d.getByRole('button',{name:button,exact:true}).click()
  ]);
  expect(res.ok(),`${method} ${resource} HTTP ${res.status()}`).toBe(true);
  const data=(await res.json()).data;expect(data?.id).toMatch(/^\d+$/);
  await expect(d).toBeHidden({timeout:30000});return data.id;
}
async function create(page,{name,type='asset',role='defaultAsset',direction='debit',amount='0',fields={}}){
  console.log(`[accounts] Create synthetic ${type}: ${name}`);
  await page.goto(`${origin}/accounts`);
  await expect(page.getByRole('heading',{name:'Accounts',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'New account',exact:true}).click();
  const d=await dialog(page,'Create an account');
  await field(d,'Account name').fill(name);
  await field(d,'Account type').selectOption(type);
  await field(d,'Currency').selectOption('PHP');
  if(type==='asset')await field(d,'Account role').selectOption(role);
  else if(type==='liability') {await field(d,'Liability type').selectOption('loan');await field(d,'Direction').selectOption(direction);await field(d,'Interest (%)').fill('2.50');await field(d,'Interest period').selectOption('yearly');}
  if(type==='asset'||type==='liability'){
    await field(d,type==='asset'?'Opening balance':'Opening amount').fill(amount);
    await field(d,'Opening balance date').fill(opening);
    await field(d,'Include in net worth').uncheck();
  }
  for(const [label,value] of Object.entries(fields))await field(d,label).fill(value);
  const id=await save(page,d,'Create account','accounts','POST');
  await detail(page,id,name);
  return id;
}
async function edit(page){await page.getByRole('button',{name:'Edit account',exact:true}).click();return dialog(page,'Edit account');}
async function layout(page,openForm,info,label){
  for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1440,height:900}]){
    await page.setViewportSize(viewport);
    for(const theme of ['light','dark']){
      console.log(`[accounts] Responsive ${label}: ${viewport.width}px ${theme}`);
      await select(page,'Color theme').selectOption(theme);
      await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
      const d=await openForm();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
      expect(await d.evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBeTruthy();
      await page.screenshot({path:info.outputPath(`${label}-${viewport.width}-${theme}.png`),animations:'disabled'});
      await d.getByRole('button',{name:'Cancel',exact:true}).click();await expect(d).toBeHidden();
    }
  }
}
test.beforeEach(async({context,page})=>{
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  // The parent verifies version and exact disposable email directly. The browser
  // must see the same two dated fixture accounts via reviewed proxy routes.
  // The disposable PAT never enters the browser, traces or test process.
  const anchors=JSON.parse(process.env.PARITY_BROWSER_ANCHORS||'[]');
  expect(anchors,'Expected two disposable fixture anchors').toHaveLength(2);
  for(const anchor of anchors){
    expect(anchor.id).toMatch(/^[0-9]+$/);
    const data=await read(page,`accounts/${anchor.id}?date=${browserAnchorDate}`);
    expect(matchesBrowserFixture(data,anchor),'Disposable fixture identity and balance').toBe(true);
  }
});

test('M1.1 asset metadata, exact decimals, role edits, clearing and responsive forms',async({page},info)=>{
  const name=prefix+'asset';
  // Generate unique, checksum-valid synthetic banking identifiers for safe reruns after a partial failure.
  const digits=BigInt(`0x${process.env.PARITY_BROWSER_RUN}`).toString().slice(-8).padStart(8,'0');
  const bban=`WEST123456${digits}`;
  const numeric=(bban+'GB00').replace(/[A-Z]/g,ch=>String(ch.charCodeAt(0)-55));
  const iban=`GB${String(98n-BigInt(numeric)%97n).padStart(2,'0')}${bban}`;
  const bank={ 'Account number':`000${digits}`,IBAN:iban,BIC:'WESTGB2L','Virtual balance (optional)':'5.67','Notes (optional)':'Synthetic asset note'};
  const id=await create(page,{name,role:'savingAsset',amount:'1000',fields:bank});
  const original=await account(page,id);
  expect(original).toMatchObject({name,account_role:'savingAsset',currency_code:'PHP',account_number:bank['Account number'],iban:bank.IBAN,bic:bank.BIC,notes:bank['Notes (optional)'],include_net_worth:false,active:true});
  decimal(original.virtual_balance,'5.67');decimal(original.opening_balance,'1000');expect(cents(original.current_balance)-cents(original.opening_balance)).toBe(cents('5.67'));
  await expect(page.getByText('Virtual balance',{exact:true})).toBeVisible();
  await expect(definition(page,'Account number')).toHaveText(`•••• ${bank['Account number'].slice(-4)}`);
  await expect(definition(page,'IBAN')).toHaveText(`•••• ${bank.IBAN.slice(-4)}`);
  await expect(definition(page,'BIC')).toHaveText(bank.BIC);
  let d=await edit(page);const renamed=name+' renamed';await field(d,'Account name').fill(renamed);await save(page,d,'Save changes',`accounts/${id}`,'PUT');
  await detail(page,id,renamed);
  const after=await account(page,id);
  for(const key of ['iban','bic','account_number','notes','account_role','currency_code','include_net_worth','active'])expect(after[key],key).toBe(original[key]);
  decimal(after.virtual_balance,original.virtual_balance);decimal(after.opening_balance,original.opening_balance);decimal(after.current_balance,original.current_balance);
  d=await edit(page);await field(d,'Account role').selectOption('ccAsset');await field(d,'Monthly payment date').fill('2026-11-15');await save(page,d,'Save changes',`accounts/${id}`,'PUT');
  let a=await account(page,id);expect(a.account_role).toBe('ccAsset');expect(a.monthly_payment_date.slice(0,10)).toBe('2026-11-15');
  d=await edit(page);await field(d,'Account role').selectOption('cashWalletAsset');await expect(d.getByText(/removes its payment details/)).toBeVisible();await save(page,d,'Save changes',`accounts/${id}`,'PUT');
  a=await account(page,id);expect(a.account_role).toBe('cashWalletAsset');expect(blank(a.monthly_payment_date)).toBe(true);
  d=await edit(page);for(const label of ['Account number','IBAN','BIC','Notes (optional)'])await field(d,label).fill('');await field(d,'Virtual balance (optional)').fill('0');await save(page,d,'Save changes',`accounts/${id}`,'PUT');
  a=await account(page,id);for(const key of ['account_number','iban','bic','notes'])expect(blank(a[key]),key).toBe(true);decimal(a.virtual_balance,'0');decimal(a.current_balance,'1000');decimal(a.opening_balance,'1000');
  await detail(page,id,renamed);await layout(page,()=>edit(page),info,'asset-edit');
});

async function movement(page,liability,bank,action,label,amount,description,type,from,to){
  await page.getByRole('button',{name:'Record movement',exact:true}).click();const d=await dialog(page,'Record liability movement');
  console.log(`[accounts] Select ${label} and synthetic asset account`);
  await select(d,'Action').selectOption(action);
  const asset=select(d,'Asset account');
  await expect(asset).toBeEnabled();
  await asset.selectOption(bank);
  await expect(select(d,'Action')).toHaveValue(action);
  await expect(asset).toHaveValue(bank);
  await field(d,'Amount (PHP)').fill(amount);await field(d,'Date').fill(date);await field(d,'Description').fill(description);
  await expect(d.getByRole('heading',{name:'Movement details'})).toBeVisible();
  const id=await save(page,d,label,'transactions','POST');
  const saved=await read(page,`transactions/${id}`);const entries=saved.attributes.transactions;expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({type,source_id:from,destination_id:to,description,currency_code:'PHP'});decimal(entries[0].amount,amount);
  // Confirm the UI-selected account itself was involved, not a same-name counterparty.
  const groups=await read(page,`accounts/${liability}/transactions?limit=50&page=1`);
  expect(groups.filter(x=>x.id===id)).toHaveLength(1);
  return id;
}
for(const direction of ['debit','credit']){
  test(`M1.2 ${direction==='debit'?'borrow and repay':'lend and receive repayment'} through the UI`,async({page},info)=>{
    const bankName=prefix+direction+' cash',name=prefix+direction+' liability';
    const bank=await create(page,{name:bankName,amount:'1000'});
    const liab=await create(page,{name,type:'liability',direction,fields:{'Notes (optional)':'Synthetic liability note'}});
    let a=await account(page,liab);expect(a).toMatchObject({liability_type:'loan',liability_direction:direction,interest_period:'yearly',notes:'Synthetic liability note'});decimal(a.current_balance,'0');decimal(a.debt_amount,'0');
    const d=await edit(page);await field(d,'Liability type').selectOption('debt');await field(d,'Interest (%)').fill('3.75');await field(d,'Interest period').selectOption('monthly');await field(d,'Notes (optional)').fill('Edited liability note');await save(page,d,'Save changes',`accounts/${liab}`,'PUT');
    a=await account(page,liab);expect(a).toMatchObject({liability_type:'debt',liability_direction:direction,interest_period:'monthly',notes:'Edited liability note',currency_code:'PHP',include_net_worth:false});decimal(a.interest,'3.75');decimal(a.current_balance,'0');
    const debit=direction==='debit';
    const first=await movement(page,liab,bank,debit?'borrow':'lend',debit?'Borrow money':'Lend money','100',prefix+direction+' movement 1',debit?'deposit':'withdrawal',debit?liab:bank,debit?bank:liab);
    decimal((await account(page,bank)).current_balance,debit?'1100':'900');a=await account(page,liab);decimal(a.current_balance,debit?'-100':'100');decimal(a.debt_amount,'100');
    const second=await movement(page,liab,bank,debit?'repay':'receive',debit?'Repay debt':'Receive repayment','25',prefix+direction+' movement 2',debit?'withdrawal':'deposit',debit?bank:liab,debit?liab:bank);
    expect(second).not.toBe(first);
    decimal((await account(page,bank)).current_balance,debit?'1075':'925');a=await account(page,liab);decimal(a.current_balance,debit?'-75':'75');decimal(a.debt_amount,'75');
    await detail(page,liab,name);
    await expect(page.getByText(debit?'Debt amount':'Amount owed to you',{exact:true})).toBeVisible();
    await expect(definition(page,debit?'Debt amount':'Amount owed to you')).toContainText('75.00');
    if(debit){
      await layout(page,()=>edit(page),info,'liability-edit');
      await layout(page,async()=>{await page.getByRole('button',{name:'Record movement',exact:true}).click();return dialog(page,'Record liability movement');},info,'liability-movement');
    }
  });
}

// M1.3 uses the verified managed session; only synthetic transactions are seeded through
// the API. Account creation, search, rename, notes and date filtering are exercised in the UI.
test('M1.3 expense and revenue search, editing and period views',async({page},info)=>{
  const base=`Parity counterparties ${process.env.PARITY_BROWSER_RUN} `;
  const cash=await create(page,{name:base+'cash',amount:'1000'});
  const ids={};
  for(const type of ['expense','revenue']){
    const name=base+type;
    const id=await create(page,{name,type,fields:{'Notes (optional)':'Original counterparty note'}});ids[type]=id;
    const before=await account(page,id);
    expect(before).toMatchObject({name,type,notes:'Original counterparty note'});
    // Two different dates make the period filter observable; no rule or webhook processing.
    for(const [suffix,day,amount] of [['early','2025-01-02','12.34'],['late','2025-01-03','23.45']]){
      const withdrawal=type==='expense';
      const description=base+type+' '+suffix;
      const res=await page.request.post(`${origin}${path}transactions`,{headers:{Origin:origin},data:{apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,transactions:[{type:withdrawal?'withdrawal':'deposit',source_id:withdrawal?cash:id,destination_id:withdrawal?id:cash,currency_code:'PHP',amount,date:day+'T12:00:00+08:00',description}]},timeout:15000,maxRedirects:0});
      expect(res.ok(),`Seed ${type} ${suffix}: HTTP ${res.status()}`).toBe(true);
      const tx=(await res.json()).data;const saved=(await read(page,`transactions/${tx.id}`)).attributes.transactions;
      expect(saved).toHaveLength(1);expect(saved[0]).toMatchObject({description,source_id:withdrawal?cash:id,destination_id:withdrawal?id:cash,currency_code:'PHP'});decimal(saved[0].amount,amount);
    }
    await detail(page,id,name);
    let d=await edit(page);await field(d,'Account name').fill(name+' renamed');await save(page,d,'Save changes',`accounts/${id}`,'PUT');
    await detail(page,id,name+' renamed');
    expect((await account(page,id)).notes).toBe('Original counterparty note');
    d=await edit(page);await field(d,'Notes (optional)').fill('Updated counterparty note');await save(page,d,'Save changes',`accounts/${id}`,'PUT');
    await detail(page,id,name+' renamed');
    const after=await account(page,id);
    expect(after).toMatchObject({name:name+' renamed',type,notes:'Updated counterparty note'});
    for(const key of ['active','currency_code','include_net_worth'])expect(after[key],key).toBe(before[key]);
    await expect(page.getByText('Updated counterparty note',{exact:true})).toBeVisible();
    const early=page.getByText(base+type+' early',{exact:true}),late=page.getByText(base+type+' late',{exact:true});
    await expect(early).toBeVisible();await expect(late).toBeVisible();
    await page.getByLabel('From date',{exact:true}).fill('2025-01-02');await page.getByLabel('To date',{exact:true}).fill('2025-01-02');
    const [periodResponse]=await Promise.all([page.waitForResponse(r=>{const u=new URL(r.url());return u.origin===origin&&u.pathname===`${path}accounts/${id}/transactions`&&u.searchParams.get('start')==='2025-01-02'&&u.searchParams.get('end')==='2025-01-03'&&r.request().method()==='GET';},{timeout:30000}),page.getByRole('button',{name:'Apply period',exact:true}).click()]);
    expect(periodResponse.ok(),`Single-day ${type} widened request: HTTP ${periodResponse.status()}`).toBe(true);
    const periodRows=(await periodResponse.json()).data.flatMap(g=>g.attributes.transactions);
    expect(periodRows.some(t=>t.description===base+type+' early')).toBe(true);
    // The neighboring transaction may be returned by Firefly, but must never appear in the exact UI period.
    await expect(early).toBeVisible();await expect(late).toHaveCount(0);
    await expect(page.getByLabel('From date',{exact:true})).toHaveValue('2025-01-02');await expect(page.getByLabel('To date',{exact:true})).toHaveValue('2025-01-02');
    await page.getByLabel('From date',{exact:true}).fill('2025-01-21');await page.getByRole('button',{name:'Apply period',exact:true}).click();
    await expect(page.getByText('Choose valid start and end dates, with the start on or before the end.',{exact:true})).toBeVisible();await expect(early).toBeVisible();
    await page.getByRole('button',{name:'All dates',exact:true}).click();await expect(late).toBeVisible();await expect(early).toBeVisible();
    await page.goto(`${origin}/accounts`);
    await page.getByLabel('Search accounts',{exact:true}).fill(name+' renamed');
    const [searchResponse]=await Promise.all([page.waitForResponse(r=>{const u=new URL(r.url());return u.origin===origin&&u.pathname===`${path}search/accounts`&&u.searchParams.get('query')===name+' renamed'&&r.request().method()==='GET';},{timeout:30000}),page.getByRole('button',{name:'Search',exact:true}).click()]);
    expect(searchResponse.ok()).toBe(true);expect((await searchResponse.json()).data.some(a=>a.id===id)).toBe(true);
    const result=page.locator(`a[href="/accounts/${id}"]`);
    await expect(result).toBeVisible();await expect(page.locator(`a[href="/accounts/${cash}"]`)).toHaveCount(0);
    await result.click();await expect(page.getByRole('heading',{name:name+' renamed',exact:true})).toBeVisible();
    for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1440,height:900}]){
      await page.setViewportSize(viewport);
      for(const theme of ['light','dark']){
        console.log(`[accounts] ${type} period view ${viewport.width}px ${theme}`);
        await select(page,'Color theme').selectOption(theme);await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
        await page.getByLabel('From date',{exact:true}).scrollIntoViewIfNeeded();
        await page.screenshot({path:info.outputPath(`${type}-period-${viewport.width}-${theme}.png`),animations:'disabled'});
      }
    }
  }
  decimal((await account(page,cash)).current_balance,'1000');
  expect(ids.expense).not.toBe(ids.revenue);
});

// M1.4 status: exercise all four supported account groups and verify stored data.
const statusMetadata=['name','type','currency_code','account_role','include_net_worth','notes','opening_balance','opening_balance_date','current_balance','liability_type','liability_direction','interest','interest_period','debt_amount'];
function preservedMetadata(before,after){
  for(const key of statusMetadata){
    if(['opening_balance','current_balance','debt_amount'].includes(key)&&!blank(before[key])&&!blank(after[key]))decimal(after[key],before[key]);
    else expect(after[key],`Preserve ${key}`).toBe(before[key]);
  }
}
async function searchAccount(page,name,archived=false){
  const [activeResponse]=await Promise.all([page.waitForResponse(r=>{const u=new URL(r.url());return u.origin===origin&&u.pathname===`${path}accounts`&&u.searchParams.get('active')==='true'&&r.request().method()==='GET';},{timeout:30000}),page.goto(`${origin}/accounts`)]);
  expect(activeResponse.ok()).toBe(true);expect((await activeResponse.json()).data.every(a=>a.attributes.active===true)).toBe(true);
  await expect(page.getByRole('heading',{name:'Accounts',exact:true})).toBeVisible();
  const status=page.getByRole('button',{name:archived?'Archived':'Active',exact:true});
  if(archived){
    const [res]=await Promise.all([page.waitForResponse(r=>{const u=new URL(r.url());return u.origin===origin&&u.pathname===`${path}accounts`&&u.searchParams.get('active')==='false'&&r.request().method()==='GET';},{timeout:30000}),status.click()]);
    expect(res.ok()).toBe(true); expect((await res.json()).data.every(a=>a.attributes.active===false)).toBe(true);
  }
  await expect(status).toHaveAttribute('aria-pressed','true');
  await page.getByLabel('Search accounts',{exact:true}).fill(name);
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Search results for'})).toBeVisible();
}
test('M1.4 archive and restore all account groups with native status filtering',async({page},info)=>{
  const base=prefix+'status ';
  for(const type of ['asset','expense','revenue','liability']){
    const name=base+type;
    const id=await create(page,{name,type,amount:'25.00',fields:{'Notes (optional)':'Status preservation note'}});
    const before=await account(page,id); expect(before.active).toBe(true);
    await page.getByRole('button',{name:'Archive',exact:true}).click();
    await save(page,await dialog(page,'Archive this account?'),'Archive',`accounts/${id}`,'PUT');
    const archived=await account(page,id);expect(archived.active).toBe(false);preservedMetadata(before,archived);
    await expect(page.getByRole('button',{name:'Restore',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Change position',exact:true})).toHaveCount(0);
    await searchAccount(page,name);
    await expect(page.getByText('No matching accounts',{exact:true})).toBeVisible();
    await searchAccount(page,name,true);
    const link=page.locator(`a[href="/accounts/${id}"]`);await expect(link).toBeVisible();
    if(type==='asset'){
      for(const width of [390,1440]){
        await page.setViewportSize({width,height:900});
        for(const theme of ['light','dark']){
          await select(page,'Color theme').selectOption(theme);await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
          expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
          await page.screenshot({path:info.outputPath(`archived-${width}-${theme}.png`),animations:'disabled'});
        }
      }
    }
    await link.click();await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Restore',exact:true}).click();
    await save(page,await dialog(page,'Restore this account?'),'Restore',`accounts/${id}`,'PUT');
    const restored=await account(page,id);expect(restored.active).toBe(true);preservedMetadata(before,restored);
    await searchAccount(page,name);await expect(page.locator(`a[href="/accounts/${id}"]`)).toBeVisible();
    if(type==='expense'||type==='revenue'){
      await page.locator(`a[href="/accounts/${id}"]`).click();await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
      await expect(page.getByRole('button',{name:'Change position',exact:true})).toHaveCount(0);
    }
  }
});

test('M1.4 native account positions, read-back and displayed order',async({page},info)=>{
  for(const type of ['asset','liability']){
    const base=prefix+'order '+type+' ';
    const peer=await create(page,{name:base+'A',type,amount:'100.00',fields:{'Notes (optional)':'Peer note'}});
    const id=await create(page,{name:base+'B',type,amount:'25.00',fields:{'Notes (optional)':'Position note'}});
    const before=await account(page,id),peerBefore=await account(page,peer);
    expect(Number.isSafeInteger(before.order)).toBe(true);
    await page.getByRole('button',{name:'Change position',exact:true}).click();
    const chooser=page.getByRole('combobox',{name:'Account position',exact:true});await expect(chooser).toBeVisible();
    await expect(page.getByRole('button',{name:'Save position',exact:true})).toBeDisabled();
    for(const width of [390,1440]){
      await page.setViewportSize({width,height:900});
      for(const theme of ['light','dark']){
        await select(page,'Color theme').selectOption(theme);await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
        await chooser.scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath(`${type}-position-${width}-${theme}.png`),animations:'disabled'});
      }
    }
    const positions=await chooser.locator('option').evaluateAll(opts=>opts.map(o=>o.value).filter(v=>v!==''));
    expect(positions.length).toBeGreaterThan(0);
    expect(positions).not.toContain(String(before.order));
    // Prefer a known valid position already occupied by a peer. The asset probe verified 1.
    const target=positions.includes('1')?'1':positions.includes(String(peerBefore.order))?String(peerBefore.order):positions[0];
    await chooser.selectOption(target);
    const [res]=await Promise.all([page.waitForResponse(r=>r.url()===`${origin}${path}accounts/${id}`&&r.request().method()==='PUT',{timeout:30000}),page.getByRole('button',{name:'Save position',exact:true}).click()]);
    expect(res.ok(),`Native ${type} order HTTP ${res.status()}`).toBe(true);
    const request=res.request().postDataJSON();expect(request.order).toBe(Number(target));
    expect(Object.keys(request).sort()).toEqual(['active','include_net_worth','name','order']);
    await expect(chooser).toHaveCount(0);await expect(page.getByRole('status').filter({hasText:/Position saved:|Firefly III saved position/})).toBeVisible();
    const saved=await account(page,id),peerSaved=await account(page,peer);
    expect(saved.order).not.toBe(before.order);preservedMetadata(before,saved);preservedMetadata(peerBefore,peerSaved);
    expect(saved.active).toBe(true);expect(peerSaved.active).toBe(true);
    await detail(page,id,base+'B');
    await expect(page.getByText('Current position',{exact:true}).locator('..').locator('p').nth(1)).toHaveText(String(saved.order));
    await searchAccount(page,base);
    const a=page.locator(`a[href="/accounts/${peer}"]`),b=page.locator(`a[href="/accounts/${id}"]`);
    await expect(a).toBeVisible();await expect(b).toBeVisible();
    const list=await page.locator('a[href^="/accounts/"]').evaluateAll(links=>links.map(l=>l.getAttribute('href')));
    const actualBefore=list.indexOf(`/accounts/${peer}`)<list.indexOf(`/accounts/${id}`);
    // Ties are resolved by account name (A before B), never by invented order numbers.
    expect(actualBefore).toBe(peerSaved.order<=saved.order);
  }
});

// Read the original immutable seeded accounts; never change their metadata or journal entries.
test('M1.5 historical native balances, opening semantics and account activity periods',async({page},info)=>{
  async function seeded(name){
    const rows=await read(page,`search/accounts?field=name&type=all&query=${encodeURIComponent(name)}&limit=50&page=1`);
    const exact=rows.filter(a=>a.attributes.name===name);expect(exact).toHaveLength(1);return exact[0].id;
  }
  async function snapshot(id,day,expected){
    console.log(`[accounts] Historical balance ${day}`);
    const region=page.getByRole('region',{name:'Historical balance',exact:true});
    await region.getByLabel('Balance date',{exact:true}).fill(day);
    const [res]=await Promise.all([page.waitForResponse(r=>{const u=new URL(r.url());return u.origin===origin&&u.pathname===`${path}accounts/${id}`&&u.searchParams.get('date')===day&&r.request().method()==='GET';},{timeout:30000}),region.getByRole('button',{name:'View balance',exact:true}).click()]);
    expect(res.ok(),`Dated balance HTTP ${res.status()}`).toBe(true);
    const saved=(await res.json()).data.attributes;
    expect(saved.current_balance_date.slice(0,10)).toBe(day);decimal(saved.current_balance,expected);
    const value=region.locator('[data-slot="money-text"]');
    await expect(value).toContainText(expected.replace(/^-/, '').replace(/\B(?=(\d{3})+\.)/g,','));
    if(expected.startsWith('-'))await expect(value).toContainText(/[-−]/);
  }
  // The seeded date and currency expectations are independent of the UI request.
  for(const [name,initial,closing] of [['Parity M03 PHP','1000.00','1249.00'],['Parity M03 USD','50.00','52.00']]){
    const id=await seeded(name);await detail(page,id,name);
    await expect(definition(page,'Opening balance')).toContainText(initial.replace(/\B(?=(\d{3})+\.)/g,','));
    await expect(page.getByText('About opening balances',{exact:true})).toBeVisible();
    const current=page.getByText('Current balance',{exact:true}).locator('..').locator('[data-slot="money-text"]').first();
    await expect(current).toBeVisible();const before=await current.textContent();
    await snapshot(id,'2024-12-31','0.00');
    await snapshot(id,opening,initial);
    await snapshot(id,asOf,closing);
    await expect(current).toHaveText(before);
    if(name.endsWith('PHP')){
      await expect(page.getByText('Parity M03 Income entry',{exact:true})).toBeVisible();
      await page.getByLabel('From date',{exact:true}).fill('2025-01-02');await page.getByLabel('To date',{exact:true}).fill('2025-01-02');
      await page.getByRole('button',{name:'Apply period',exact:true}).click();
      await expect(page.getByText('Parity M03 Income entry',{exact:true})).toBeVisible();
      await expect(page.getByText('Parity M03 Split entry A',{exact:true})).toBeVisible();
      await page.getByLabel('From date',{exact:true}).fill('2025-01-10');await page.getByLabel('To date',{exact:true}).fill('2025-01-11');
      await page.getByRole('button',{name:'Apply period',exact:true}).click();
      await expect(page.getByText('No transactions in this period',{exact:true})).toBeVisible();
      await page.getByRole('button',{name:'All dates',exact:true}).click();await expect(page.getByText('Parity M03 Income entry',{exact:true})).toBeVisible();
      for(const width of [390,768,1440]){
        await page.setViewportSize({width,height:900});
        for(const theme of ['light','dark']){
          await select(page,'Color theme').selectOption(theme);await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
          expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
          await page.getByRole('region',{name:'Historical balance'}).scrollIntoViewIfNeeded();
          await page.screenshot({path:info.outputPath(`historical-${width}-${theme}.png`),animations:'disabled'});
        }
      }
    }
  }
  const name=prefix+'historical liability';const id=await create(page,{name,type:'liability',amount:'25.00'});
  await expect(definition(page,'Opening balance')).toContainText('25.00');
  await snapshot(id,asOf,'-25.00');
  await page.getByLabel('From date',{exact:true}).fill('2025-01-10');await page.getByLabel('To date',{exact:true}).fill('2025-01-11');
  await page.getByRole('button',{name:'Apply period',exact:true}).click();await expect(page.getByText('No transactions in this period',{exact:true})).toBeVisible();
  const region=page.getByRole('region',{name:'Historical balance'});
  await region.getByLabel('Balance date',{exact:true}).fill('');await region.getByRole('button',{name:'View balance',exact:true}).click();
  await expect(region.getByRole('alert')).toHaveText('Choose a valid date on or before today.');
  await expect(region.locator('[data-slot="money-text"]')).toContainText('25.00');
});

// One-off bounded-release probe. Uses the existing Step 2 audit records, never seeds new ones.
// Not registered in the normal seven-case account suite.
if(process.env.PARITY_DATE_PROBE==='1')test('Release I1 Transactions date filter',async({page})=>{
  const audit='Parity audit 1ddda28d9c ';
  const fixtures=[['159','prev','2025-02-27','1'],['160','month late','2025-02-28','2'],['161','offset crosses','2025-03-01','4'],['162','next','2025-03-01','8']];
  for(const [id,suffix,day,amount] of fixtures){
    const group=await read(page,`transactions/${id}`);
    const entries=group.attributes.transactions;
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({description:audit+suffix,currency_code:'PHP',type:'deposit'});
    expect(entries[0].date.slice(0,10)).toBe(day);decimal(entries[0].amount,amount);
  }
  console.log('[I1] Verified the four existing synthetic records by ID; no writes.');
  await page.goto(`${origin}/transactions`);
  await expect(page.getByRole('heading',{name:'Transactions',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Filters',exact:true}).click();
  async function apply(from,to){
    await page.getByLabel('From',{exact:true}).fill(from);
    await page.getByLabel('To',{exact:true}).fill(to);
    const [response]=await Promise.all([
      page.waitForResponse(r=>{const u=new URL(r.url());return u.origin===origin&&u.pathname===`${path}transactions`&&u.searchParams.get('start')===from&&r.request().method()==='GET';},{timeout:30000}),
      page.getByRole('button',{name:'Apply',exact:true}).click()
    ]);
    console.log(`[I1] GET transactions ${from} to ${to}: HTTP ${response.status()}`);
    expect(response.ok(),'Transactions date request must succeed').toBe(true);
    const body=await response.json();
    // The known audit range is small. Do not claim the visibility result on a partial page.
    expect(body.meta.pagination.total_pages,'Probe range must fit in one page; otherwise inconclusive').toBeLessThanOrEqual(1);
    return body.data.flatMap(group=>group.attributes.transactions).filter(t=>t.description.startsWith(audit));
  }
  const broad=await apply('2025-02-27','2025-03-01');
  for(const [,suffix] of fixtures){
    expect(broad.some(t=>t.description===audit+suffix),`Baseline API: ${suffix}`).toBe(true);
    await expect(page.getByText(audit+suffix,{exact:true})).toBeVisible();
  }
  console.log('[I1] Baseline: previous, selected and next-day records displayed.');
  const narrow=await apply('2025-02-28','2025-02-28');
  console.log('[I1] Same-day raw audit rows: '+JSON.stringify(narrow.map(t=>({description:t.description,date:t.date,amount:t.amount}))));
  await expect(page.getByText(audit+'month late',{exact:true})).toBeVisible();
  for(const suffix of ['prev','offset crosses','next'])await expect(page.getByText(audit+suffix,{exact:true})).toHaveCount(0);
  await expect(page.getByLabel('From',{exact:true})).toHaveValue('2025-02-28');
  await expect(page.getByLabel('To',{exact:true})).toHaveValue('2025-02-28');
  console.log('[I1] Selected day retained; previous and next-day records excluded in Transactions UI.');
});
