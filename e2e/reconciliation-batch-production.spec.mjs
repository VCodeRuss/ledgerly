import {test,expect} from '@playwright/test';
const origin=process.env.PARITY_BROWSER_ORIGIN,phase=process.env.PARITY_BATCH_PHASE;
const accountId='416',prefix='Parity M35 3829f800278c ',endpoint='/api/reconciliation/batch',timeout=180000;
test(`production browser ${phase} against disposable backend`,async({page,context})=>{
  const blocked=[],errors=[];page.on('pageerror',()=>errors.push('page error'));
  await context.route('**/*',async route=>{const r=route.request(),u=new URL(r.url());if(u.origin===origin&&r.method()==='GET')return route.continue();if(u.origin===origin&&r.method()==='POST'&&u.pathname===endpoint){const data=r.postDataJSON();if(data.accountId===accountId&&['inspect','review-apply','confirm','recover','history','review-undo'].includes(data.action))return route.continue();}blocked.push('unexpected request');return route.abort();});
  await page.goto(`${origin}/accounts/${accountId}`);await expect(page.getByRole('heading',{name:prefix+'statement',exact:true})).toBeVisible({timeout});await page.getByRole('button',{name:'Reconcile',exact:true}).click();
  const panel=page.getByRole('region',{name:'Reconciliation apply and undo'});await expect(panel).toBeVisible();
  async function response(action,trigger,status=200){const pending=page.waitForResponse(r=>r.url()===origin+endpoint&&r.request().method()==='POST'&&r.request().postDataJSON().action===action,{timeout});await trigger();const r=await pending;expect(r.status()).toBe(status);return r.json();}
  async function post(input){return page.evaluate(async({endpoint,accountId,input})=>{const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,accountId})});return {http:r.status,status:(await r.json()).status};},{endpoint,accountId,input});}
  const history=()=>response('history',()=>panel.getByRole('button',{name:'Load recorded operations',exact:true}).click());
  const recover=async id=>{await panel.getByLabel('Recorded operation ID',{exact:true}).fill(id);const value=await response('recover',()=>panel.getByRole('button',{name:'Check recorded state',exact:true}).last().click());expect(value.completeAndCurrent).toBe(true);expect(value.snapshotMatchesVerifiedPrefix).toBe(true);expect(value.progress).toEqual({status:'complete',rows:[{groupId:'315',status:'verified'},{groupId:'316',status:'verified'}],remaining:[]});};
  const prior=await history();expect(prior.status).toBe('history');let review,applyId;
  if(phase==='apply'){
    expect(prior.operations).toEqual([]);
    await page.getByLabel('Statement start',{exact:true}).fill('2025-06-01');await page.getByLabel('Statement end',{exact:true}).fill('2025-06-30');
    const preview=await response('inspect',()=>panel.getByRole('button',{name:'Load batch statement'}).click());expect(preview.status).toBe('preview');expect(preview.writeEnabled).toBe(true);expect(preview.range).toEqual({start:'2025-06-01',end:'2025-06-30'});expect(Number(preview.opening)).toBe(0);expect(Number(preview.closing)).toBe(150);expect(preview.currency).toBe('PHP');expect(preview.rows.map(r=>[r.groupId,r.journalId,r.reconciled])).toEqual([['315','336',false],['315','337',false],['316','338',false],['316','339',false]]);
    for(const i of [1,2])await panel.getByRole('checkbox',{name:new RegExp(`${prefix}split ${i} journal 1`)}).check();await panel.getByLabel('Statement ending balance (PHP)',{exact:true}).fill('90.00');review=await response('review-apply',()=>panel.getByRole('button',{name:'Review selected journals'}).click());applyId=review.operationId;
  }else{
    expect(prior.operations).toHaveLength(1);expect(prior.operations[0].direction).toBe('apply');expect(prior.operations[0].status).toBe('complete');applyId=prior.operations[0].operationId;await recover(applyId);review=await response('review-undo',()=>panel.getByRole('button',{name:'Review recorded undo',exact:true}).click());expect(review.operationId).not.toBe(applyId);
  }
  expect(review.status).toBe('review');expect(review.direction).toBe(phase);expect(review.writeEnabled).toBe(true);expect(review.groups.map(g=>[g.groupId,g.journalIds])).toEqual([['315',['336']],['316',['338']]]);
  const region=panel.getByRole('region',{name:'Review batch reconciliation'});await expect(region.getByText(phase==='apply'?'Unreconciled → reconciled':'Reconciled → unreconciled',{exact:true})).toHaveCount(2);await expect(region.getByText('Remains unreconciled',{exact:true})).toHaveCount(2);
  const confirm=region.getByRole('button',{name:`Confirm ${phase}`,exact:true});await expect(confirm).toBeEnabled();const completed=await response('confirm',()=>confirm.click());expect(completed.status).toBe('complete');expect(completed.operationId).toBe(review.operationId);await expect(panel.getByText('Operation verified. Reload the statement.',{exact:true})).toBeVisible({timeout});await recover(review.operationId);
  expect(await post({action:'confirm',token:review.token,confirmed:true})).toEqual({http:409,status:'blocked'});
  const after=await history();expect(after.operations).toHaveLength(phase==='apply'?1:2);expect(after.operations.find(op=>op.operationId===review.operationId)?.status).toBe('complete');if(phase==='undo'){expect(after.operations.find(op=>op.operationId===review.operationId)?.originalApply).toBe(applyId);expect(await post({action:'review-undo',operationId:applyId})).toEqual({http:409,status:'blocked'});}
  expect(blocked).toEqual([]);expect(errors).toEqual([]);
});
