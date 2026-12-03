import {test,expect} from '@playwright/test';
const scope=JSON.parse(process.env.PARITY_APPLY_SCOPE??'null'),origin=process.env.PARITY_BROWSER_ORIGIN;
if(!scope||scope.run!==process.env.PARITY_BROWSER_RUN||scope.prefix!==`Parity M32 ${scope.run} `||![scope.account,scope.group,scope.journal,scope.sibling].every(x=>/^[1-9]\d*$/.test(x)))throw Error('Missing verified synthetic scope');
test('recorded undo confirmation, discarded response and read-only recovery',async({page,context})=>{
  const actions=[],blocked=[],errors=[];let confirmed=false,serverStatus=null;
  page.on('pageerror',()=>errors.push('page error'));
  await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==origin){blocked.push('external');return route.abort();}
    if(req.method()==='GET')return route.continue();
    if(req.method()!=='POST'||u.pathname!=='/api/reconciliation/flag'){blocked.push('unexpected mutation');return route.abort();}
    const input=req.postDataJSON();
    if(input.accountId!==scope.account||!['undo-review','undo-cancel','undo-confirm','undo-recover'].includes(input.action)){blocked.push('out of scope');return route.abort();}
    actions.push(input.action);
    if(input.action!=='undo-confirm')return route.continue();
    if(confirmed||input.confirmed!==true){blocked.push('duplicate confirmation');return route.abort();}
    confirmed=true;
    try{const response=await route.fetch({maxRetries:0,maxRedirects:0,timeout:180000});serverStatus=(await response.json()).status;}
    finally{await route.abort('failed');}
  });
  await page.goto(`${origin}/accounts/${scope.account}`);
  await expect(page.getByRole('heading',{name:scope.prefix+'statement',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Reconcile',exact:true}).click();
  const p=page.getByRole('region',{name:'Reconciliation preview'}),h=p.getByRole('region',{name:'Reconciliation history'}),u=p.getByRole('region',{name:'Recorded reconciliation undo'});
  await p.getByLabel('Statement start',{exact:true}).fill('2025-06-01');await p.getByLabel('Statement end',{exact:true}).fill('2025-06-30');
  await h.getByRole('button',{name:'Load history',exact:true}).click();
  await expect(h.getByText(`Transaction date: 2025-06-15 · Journal #${scope.journal} · Group #${scope.group}`,{exact:true})).toBeVisible({timeout:120000});
  await expect(h.getByText(new RegExp(`Journal #${scope.sibling}\\b`))).toHaveCount(0);
  const review=u.getByRole('button',{name:'Review recorded undo',exact:true}),dialog=u.getByRole('region',{name:'Confirm recorded undo'});
  await review.click();await expect(dialog).toBeVisible({timeout:120000});
  await expect(dialog.getByText('Reconciled → unreconciled',{exact:true})).toBeVisible();await expect(dialog.getByText('Remains unreconciled',{exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Cancel undo review',exact:true}).click();await expect(review).toBeVisible();
  await review.click();await expect(dialog).toBeVisible({timeout:120000});
  await dialog.getByRole('button',{name:'Confirm recorded undo',exact:true}).click();
  await expect(u.getByText(/Undo unavailable, already reserved or uncertain/)).toBeVisible({timeout:180000});expect(serverStatus).toBe('undone');
  await page.reload();await page.getByRole('button',{name:'Reconcile',exact:true}).click();
  await u.getByRole('button',{name:'Check recorded undo state',exact:true}).click();
  await expect(u.getByText(/Flag reversal and scoped readback verified/)).toBeVisible({timeout:120000});
  await p.getByLabel('Statement start',{exact:true}).fill('2025-06-01');await p.getByLabel('Statement end',{exact:true}).fill('2025-06-30');await h.getByRole('button',{name:'Load history',exact:true}).click();
  await expect(h.getByText('No verified reconciled journals or correction entries in this period.',{exact:true})).toBeVisible({timeout:120000});
  expect(actions).toEqual(['undo-review','undo-cancel','undo-review','undo-confirm','undo-recover']);expect(blocked).toEqual([]);expect(errors).toEqual([]);
});
