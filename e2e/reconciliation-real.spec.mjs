import {test,expect} from '@playwright/test';
import {previewCases,range} from '../integration/reconciliation-preview-real.mjs';
const origin=process.env.PARITY_BROWSER_ORIGIN;
const publicBase='http://127.0.0.1:18080';
const observations=new WeakMap();
test.beforeEach(async({page,context})=>{
  const blocked=[],errors=[];observations.set(page,{blocked,errors});
  page.on('pageerror',()=>errors.push('page error'));
  await context.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url());
    if(u.origin!==origin||req.method()!=='GET'){blocked.push(req.method());return r.abort();}
    return r.continue();
  });
});
test.afterEach(async({page})=>{expect(observations.get(page)).toEqual({blocked:[],errors:[]});});
async function open(page,c,ending){
  await page.goto(`${origin}/accounts/${c.id}`);
  await expect(page.getByRole('heading',{name:c.name,exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Reconcile',exact:true}).click();
  const p=page.getByRole('region',{name:'Reconciliation preview'});
  await p.getByLabel('Statement start',{exact:true}).fill(range.start);
  await p.getByLabel('Statement end',{exact:true}).fill(range.end);
  await p.getByLabel(`Statement ending balance (${c.currency})`,{exact:true}).fill(ending);
  await p.getByRole('button',{name:'Load statement',exact:true}).click();
  await expect(p.getByText('Read-only preview. Selections are not saved. Applying reconciliation flags is not available here yet.',{exact:true})).toBeVisible();
  await expect(p.getByRole('button',{name:/apply|undo|save/i})).toHaveCount(0);
  return p;
}
const diff=p=>p.getByTestId('reconciliation-difference');
const link=p=>p.getByRole('link',{name:'Open Firefly III reconciliation'});
async function fallback(p,c){
  await expect(link(p)).toHaveAttribute('href',`${publicBase}/accounts/reconcile/${c.id}/index/${range.start}/${range.end}`);
  await expect(link(p)).toHaveAttribute('target','_blank');
  await expect(link(p)).toHaveAttribute('rel','noopener noreferrer');
}
// Display symbols come from Firefly, so accept the actual currency symbol while
// checking the exact signed numeric part and the explicit currency input label.
async function amount(p,value){
  await expect.poll(async()=>{const t=await diff(p).textContent({timeout:1500});return t?.replace(/[^0-9.\-]/g,'');}).toBe(value);
}
test('recorded PHP split: partial, exact, excess and reload',async({page})=>{
  const c=previewCases[0],p=await open(page,c,'100');
  await expect(p.getByText('0 of 2 selected',{exact:true})).toBeVisible();
  const first=p.getByRole('checkbox',{name:/Journal #328/}),second=p.getByRole('checkbox',{name:/Journal #329/});
  await first.check();await expect(second).not.toBeChecked();await amount(p,'-40.00');await fallback(p,c);
  await second.check();await amount(p,'0.00');await expect(link(p)).toHaveCount(0);
  await p.getByLabel('Statement ending balance (PHP)',{exact:true}).fill('90');await amount(p,'10.00');await fallback(p,c);
  await p.getByRole('button',{name:'Reload statement',exact:true}).click();
  await expect(p.getByText('0 of 2 selected',{exact:true})).toBeVisible();await amount(p,'-90.00');
});
test('recorded USD non-primary deposit: native amounts',async({page})=>{
  const c=previewCases[1],p=await open(page,c,'22');
  await p.getByRole('checkbox',{name:/Journal #314/}).check();await amount(p,'-2.00');await fallback(p,c);
  await p.getByLabel('Statement ending balance (USD)',{exact:true}).fill('20');await amount(p,'0.00');await expect(link(p)).toHaveCount(0);
});
test('recorded cleared PHP journal: unavailable without mutation',async({page})=>{
  const c=previewCases[2],p=await open(page,c,'100');
  await expect(p.getByText('Statement preview unavailable',{exact:true})).toBeVisible();
  await expect(p.getByRole('checkbox')).toHaveCount(0);await expect(diff(p)).toHaveCount(0);await fallback(p,c);
});
