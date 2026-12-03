import {test,expect} from '@playwright/test';
const origin=process.env.PARITY_BROWSER_ORIGIN;
const prefix='Parity M35 3829f800278c ';
const accountId='416';
const oldApply='19737459-fb17-42cd-a067-06da5f721ba3',oldUndo='7a2a5158-55af-4715-9956-e98ad9d8b580';
const endpoint='/api/reconciliation/batch';
const timeout=180000;

test('actual authenticated batch review, denied confirm, cancel and recorded recovery',async({page,context})=>{
  const actions=[],blocked=[],errors=[];
  page.on('pageerror',()=>errors.push('page error'));
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==origin){blocked.push('external request');return route.abort();}
    if(req.method()==='GET')return route.continue();
    if(req.method()!=='POST'||url.pathname!==endpoint){blocked.push('unexpected mutation');return route.abort();}
    const data=req.postDataJSON();
    if(data.accountId!==accountId||!['inspect','review-apply','confirm','cancel','recover','review-undo'].includes(data.action)){blocked.push('out-of-scope request');return route.abort();}
    actions.push(data.action);return route.continue();
  });
  await page.goto(`${origin}/accounts/416`);
  await expect(page.getByRole('heading',{name:prefix+'statement',exact:true})).toBeVisible({timeout});
  await page.getByRole('button',{name:'Reconcile',exact:true}).click();
  const panel=page.getByRole('region',{name:'Batch reconciliation verification'});
  await expect(panel).toBeVisible();
  async function response(action,trigger){const result=page.waitForResponse(r=>r.url()===origin+endpoint&&r.request().method()==='POST'&&r.request().postDataJSON().action===action,{timeout});await trigger();return result;}
  const inspect=await response('inspect',()=>panel.getByRole('button',{name:'Load batch statement'}).click());
  expect(inspect.status()).toBe(200);const preview=await inspect.json();
  expect(preview.status).toBe('preview');expect(preview.writeEnabled).toBe(false);
  expect(preview.range).toEqual({start:'2025-06-01',end:'2025-06-30'});
  expect(Number(preview.opening)).toBe(0);expect(Number(preview.closing)).toBe(150);expect(preview.currency).toBe('PHP');
  expect(preview.rows.map(r=>[r.groupId,r.journalId,r.reconciled])).toEqual([['315','336',false],['315','337',false],['316','338',false],['316','339',false]]);
  await expect(panel.getByRole('checkbox')).toHaveCount(4);
  for(const i of [1,2])await panel.getByRole('checkbox',{name:new RegExp(`${prefix}split ${i} journal 1`)}).check();
  await panel.getByLabel('Statement ending balance (PHP)',{exact:true}).fill('90.00');
  const reviewed=await response('review-apply',()=>panel.getByRole('button',{name:'Review selected journals'}).click());
  expect(reviewed.status()).toBe(200);const review=await reviewed.json();expect(review.status).toBe('review');expect(review.writeEnabled).toBe(false);
  expect(review.groups.map(g=>[g.groupId,g.journalIds])).toEqual([['315',['336']],['316',['338']]]);
  const region=panel.getByRole('region',{name:'Review batch reconciliation'});
  await expect(region.getByText('Unreconciled → reconciled',{exact:true})).toHaveCount(2);
  await expect(region.getByText('Remains unreconciled',{exact:true})).toHaveCount(2);
  await expect(region.getByRole('button',{name:'Confirm apply',exact:true})).toBeDisabled();
  // Force the otherwise disabled confirmation through the real route; no backend PUT transport exists.
  async function post(data){return page.evaluate(async({endpoint,accountId,data})=>{const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,accountId})});return {http:r.status,status:(await r.json()).status};},{endpoint,accountId,data});}
  expect(await post({action:'confirm',token:review.token,confirmed:true})).toEqual({http:200,status:'not-enabled'});
  const cancelled=await response('cancel',()=>region.getByRole('button',{name:'Cancel review'}).click());expect(cancelled.status()).toBe(200);
  await expect(panel.getByText('Review cancelled.',{exact:true})).toBeVisible({timeout});
  expect(await post({action:'cancel',token:review.token})).toEqual({http:409,status:'blocked'});
  // Original Apply is no longer current after recorded Undo; reject arbitrary re-undo.
  expect(await post({action:'review-undo',operationId:oldApply})).toEqual({http:409,status:'blocked'});
  const id=panel.getByLabel('Recorded operation ID',{exact:true});
  await id.fill(oldUndo);const recovered=await response('recover',()=>panel.getByRole('button',{name:'Check recorded state'}).click());expect(recovered.status()).toBe(200);
  const recovery=await recovered.json();expect(recovery.completeAndCurrent).toBe(true);expect(recovery.snapshotMatchesVerifiedPrefix).toBe(true);
  expect(recovery.progress).toEqual({status:'complete',rows:[{groupId:'315',status:'verified'},{groupId:'316',status:'verified'}],remaining:[]});
  await expect(panel.getByText('Recorded operation verified and current.',{exact:true})).toBeVisible({timeout});
  await id.fill(oldApply);const stale=await response('recover',()=>panel.getByRole('button',{name:'Check recorded state'}).click());expect(stale.status()).toBe(200);expect((await stale.json()).completeAndCurrent).toBe(false);
  await expect(panel.getByText('Recorded state requires review. Do not retry.',{exact:true})).toBeVisible({timeout});
  // Reload has no pending review; original copied evidence remains recoverable.
  await page.reload();await page.getByRole('button',{name:'Reconcile',exact:true}).click();
  await panel.getByLabel('Recorded operation ID',{exact:true}).fill(oldUndo);
  const again=await response('recover',()=>panel.getByRole('button',{name:'Check recorded state'}).click());expect(again.status()).toBe(200);expect((await again.json()).completeAndCurrent).toBe(true);
  expect(actions).toEqual(['inspect','review-apply','confirm','cancel','cancel','review-undo','recover','recover','recover']);
  expect(blocked).toEqual([]);expect(errors).toEqual([]);
});
