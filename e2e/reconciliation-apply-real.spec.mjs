import {test,expect} from '@playwright/test';
const scope=JSON.parse(process.env.PARITY_APPLY_SCOPE??'null');
const origin=process.env.PARITY_BROWSER_ORIGIN;
if(!scope||scope.run!==process.env.PARITY_BROWSER_RUN||scope.prefix!==`Parity M32 ${scope.run} `||![scope.account,scope.group,scope.journal,scope.sibling].every(x=>/^[1-9]\d*$/.test(x)))throw Error('Missing verified synthetic scope');
test('exact flag review, cancellation, single confirmation, lost response and read-only recovery',async({page,context})=>{
  const actions=[],blocked=[],errors=[];let confirmed=false,serverStatus=null;
  page.on('pageerror',()=>errors.push('page error'));
  await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==origin){blocked.push('external');return route.abort();}
    if(req.method()==='GET')return route.continue();
    if(req.method()!=='POST'||u.pathname!=='/api/reconciliation/flag'){blocked.push('unexpected mutation');return route.abort();}
    const input=req.postDataJSON();
    if(input.accountId!==scope.account||!['review','cancel','confirm','recover'].includes(input.action)){blocked.push('out of scope');return route.abort();}
    actions.push(input.action);
    if(input.action!=='confirm')return route.continue();
    if(confirmed||input.confirmed!==true){blocked.push('duplicate confirmation');return route.abort();}
    confirmed=true;
    // Submit exactly once. Discard the browser response only AFTER the server
    // returned; no replay/retry. Recovery must use the persistent reservation.
    try{const response=await route.fetch({maxRetries:0,maxRedirects:0,timeout:180000});serverStatus=(await response.json()).status;}
    finally{await route.abort('failed');}
  });
  await page.goto(`${origin}/accounts/${scope.account}`);
  await expect(page.getByRole('heading',{name:scope.prefix+'statement',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Reconcile',exact:true}).click();
  const p=page.getByRole('region',{name:'Reconciliation preview'}),a=p.getByRole('region',{name:'Disposable reconciliation apply'});
  await p.getByLabel('Statement start',{exact:true}).fill('2025-06-01');await p.getByLabel('Statement end',{exact:true}).fill('2025-06-30');
  const ending=p.getByLabel('Statement ending balance (PHP)',{exact:true});await ending.fill('100');await p.getByRole('button',{name:'Load statement',exact:true}).click();
  await p.getByRole('checkbox',{name:new RegExp(`Journal #${scope.journal}\\b`)}).check();
  await expect(p.getByRole('checkbox',{name:new RegExp(`Journal #${scope.sibling}\\b`)})).not.toBeChecked();
  const review=a.getByRole('button',{name:'Review reconciliation',exact:true});
  await expect(review).toHaveCount(0);await expect(p.getByRole('link',{name:'Open Firefly III reconciliation'})).toBeVisible();
  await ending.fill('60');await review.click();
  const dialog=a.getByRole('region',{name:'Confirm reconciliation'});
  await expect(dialog).toBeVisible({timeout:120000});await expect(dialog.getByText('Unreconciled → reconciled',{exact:true})).toBeVisible();await expect(dialog.getByText('Remains unreconciled',{exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Cancel review',exact:true}).click();await expect(a.getByText(/No write submitted by this request/)).toBeVisible();
  expect(actions).toEqual(['review','cancel']);
  await review.click();await expect(dialog).toBeVisible({timeout:120000});
  await dialog.getByRole('button',{name:'Confirm reconciliation',exact:true}).click();
  await expect(a.getByText(/Outcome uncertain or operation already reserved/)).toBeVisible({timeout:180000});
  console.log('Confirmed server status:', ['applied','not-submitted','uncertain','rejected-unchanged'].includes(serverStatus)?serverStatus:'unknown');
  expect(serverStatus).toBe('applied');
  await page.reload();await page.getByRole('button',{name:'Reconcile',exact:true}).click();
  await a.getByRole('button',{name:'Check recorded state',exact:true}).click();
  await expect(a.getByText(/Flag applied and scoped readback verified/)).toBeVisible({timeout:120000});
  expect(actions).toEqual(['review','cancel','review','confirm','recover']);expect(blocked).toEqual([]);expect(errors).toEqual([]);
});
