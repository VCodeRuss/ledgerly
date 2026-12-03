import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import ts from 'typescript';
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
function compile(source) {
  const result = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true });
  assert.equal(result.diagnostics.length, 0);
  return `data:text/javascript;base64,${Buffer.from(result.outputText).toString('base64')}`;
}
const calendar = compile(read('lib/firefly/calendar-date.ts'));
const preflight = compile(read('lib/firefly/reconciliation-preflight.ts').replace('"./calendar-date"', JSON.stringify(calendar)));
const { observedOutcome, executeFlagOnce } = await import(compile(read('lib/firefly/reconciliation-execution.ts').replace('"./reconciliation-preflight"', JSON.stringify(preflight))));
const { reserveFlagOperation, readFlagOperation } = await import(compile(read('lib/firefly/reconciliation-journal.ts')));
const { reconciliationTestScope } = await import(compile(read('lib/firefly/reconciliation-test-gate.ts')));
const fixture = JSON.parse(read('tests/fixtures/reconciliation-flag-group.json'));
const createRecord = () => ({ review: {}, candidate: { status:'candidate', groupId:'31', journalId:'11', body:{} }, before: { detail: structuredClone(fixture), statement: { account:{id:'22',name:'Synthetic destination',type:'asset',active:true,role:'defaultAsset',currency:{code:'PHP',decimalPlaces:2}}, range:{start:'2025-06-01',end:'2025-06-30'},today:'2026-12-01',opening:{amount:'0'},activity:{complete:true,groups:[{id:'31',splits:[{journalId:'11',amount:'60',reconciled:false},{journalId:'12',amount:'40',reconciled:false}]}]} }, endpoints:[{id:'21',attributes:{current_balance:'0'}},{id:'22',attributes:{current_balance:'100'}}], dated:[{id:'22',date:'2025-06-30',amount:'100'}], associations:{groupId:'31',goalEvents:{complete:true,ids:[]},journalLinks:[]} } });
function applied(r){const a=structuredClone(r.before);a.detail.attributes.transactions[0].reconciled=true;a.detail.attributes.updated_at='2026-12-02T12:00:00+08:00';a.statement.activity.groups[0].splits[0].reconciled=true;return a;}
test('exact flag-only scoped readback confirms applied',()=>{const r=createRecord();assert.equal(observedOutcome(r,applied(r)),'applied');assert.equal(observedOutcome(r,r.before),'unchanged');assert.equal(r.before.detail.attributes.transactions[0].reconciled,false);});
test('wrong sibling, altered metadata, amount or group membership cannot confirm',()=>{const r=createRecord();for(const edit of [a=>a.detail.attributes.transactions[1].reconciled=true,a=>a.detail.attributes.transactions[1].notes='changed',a=>a.detail.attributes.transactions[0].amount='61',a=>a.detail.attributes.transactions.pop(),a=>a.detail.attributes.group_title='changed',a=>delete a.detail.attributes.updated_at,a=>a.statement.activity.groups[0].splits[1].amount='41',a=>a.statement.activity.groups.push({id:'32',splits:[]})]){const a=applied(r);edit(a);assert.equal(observedOutcome(r,a),'uncertain');}});
test('changed dated balances, endpoint metadata or associations cannot confirm',()=>{const r=createRecord();for(const edit of [a=>a.dated[0].amount='101',a=>a.endpoints[0].attributes.current_balance='1',a=>a.associations.goalEvents.ids.push('7'),a=>a.statement.opening.amount='1']){const a=applied(r);edit(a);assert.equal(observedOutcome(r,a),'uncertain');}});
test('durable claim precedes single transport and independent observation',async()=>{const r=createRecord(),order=[];assert.equal(await executeFlagOnce(r,{claim:async()=>{order.push('reserve');return true;},send:async()=>{order.push('send');return 200;},observe:async()=>{order.push('read');return applied(r);}}),'applied');assert.deepEqual(order,['reserve','send','read']);});
test('failed claim or duplicate suppresses all transport and reads',async()=>{const r=createRecord();for(const claim of [async()=>false,async()=>{throw Error('storage');}]) assert.equal(await executeFlagOnce(r,{claim,send:async()=>assert.fail('send'),observe:async()=>assert.fail('read')}),'not-submitted');});
test('lost response can be recovered by exact independent applied state',async()=>{const r=createRecord();let sends=0;assert.equal(await executeFlagOnce(r,{claim:async()=>true,send:async()=>{sends++;throw Error('lost');},observe:async()=>applied(r)}),'applied');assert.equal(sends,1);});
test('lost response with unchanged state remains uncertain, never retry',async()=>{const r=createRecord();let sends=0;assert.equal(await executeFlagOnce(r,{claim:async()=>true,send:async()=>{sends++;throw Error('lost');},observe:async()=>r.before}),'uncertain');assert.equal(sends,1);});
test('explicit rejection with verified unchanged scope is separately recorded',async()=>{const r=createRecord();assert.equal(await executeFlagOnce(r,{claim:async()=>true,send:async()=>422,observe:async()=>r.before}),'rejected-unchanged');for(const status of [200,500])assert.equal(await executeFlagOnce(r,{claim:async()=>true,send:async()=>status,observe:async()=>r.before}),'uncertain');});
test('failed readback or side effects override HTTP success',async()=>{const r=createRecord();const bad=applied(r);bad.dated[0].amount='101';for(const observe of [async()=>{throw Error('read failed');},async()=>bad])assert.equal(await executeFlagOnce(r,{claim:async()=>true,send:async()=>200,observe}),'uncertain');});
test('exclusive reservation survives second process-style invocation and preserves original bytes',async()=>{const dir=await mkdtemp(join(tmpdir(),'ledgerly-flag-'));try{const file=join(dir,'flag-31.json'),r=createRecord();const saved={binding:'synthetic',record:r};const outcomes=await Promise.allSettled([reserveFlagOperation(file,saved),reserveFlagOperation(file,{...saved,binding:'different'})]);assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);assert.equal(outcomes.filter(x=>x.status==='rejected').length,1);const original=await readFile(file,'utf8');await assert.rejects(reserveFlagOperation(file,saved),{code:'EEXIST'});assert.equal(await readFile(file,'utf8'),original);assert.deepEqual(await readFlagOperation(file),JSON.parse(original));}finally{await rm(dir,{recursive:true,force:true});}});
test('partial reservation is not automatically removed or overwritten',async()=>{const dir=await mkdtemp(join(tmpdir(),'ledgerly-flag-'));try{const file=join(dir,'flag-31.json');await writeFile(file,'{');await assert.rejects(readFlagOperation(file));await assert.rejects(reserveFlagOperation(file,{binding:'x',record:createRecord()}),{code:'EEXIST'});assert.equal(await readFile(file,'utf8'),'{');}finally{await rm(dir,{recursive:true,force:true});}});
const env={LEDGERLY_RECONCILIATION_DISPOSABLE:'1',LEDGERLY_RECONCILIATION_ACCOUNT:'22',LEDGERLY_RECONCILIATION_GROUP:'31',LEDGERLY_RECONCILIATION_JOURNAL:'11',LEDGERLY_RECONCILIATION_USER:'1',LEDGERLY_RECONCILIATION_JOURNAL_DIR:'C:/ledgerly/verification',LEDGERLY_RECONCILIATION_FIXTURE_PREFIX:'Parity M32 abcdef123456 '};
test('default, demo, production and incomplete scopes are denied',()=>{const base='http://localhost:18080';assert.equal(reconciliationTestScope({},base),null);assert.equal(reconciliationTestScope({...env,DEMO:'1'},base),null);for(const bad of ['http://localhost:8080','http://127.0.0.1:18080','https://example.com'])assert.equal(reconciliationTestScope(env,bad),null);for(const key of Object.keys(env))assert.equal(reconciliationTestScope({...env,[key]:undefined},base),null,key);assert.equal(reconciliationTestScope(env,base).account,'22');});
test('generic proxy still excludes reconciliation updates and dedicated route gates Apply and recorded Undo',()=>{
  const proxy=read('lib/firefly/proxy-input.ts'),route=read('app/api/reconciliation/flag/route.ts');
  assert.match(proxy,/const splitUpdateShape = shape\(\{\.\.\.splitFields,transaction_journal_id:id\}/);
  assert.doesNotMatch(proxy.match(/const splitFields: Fields = [^\n]+/)[0],/\breconciled\b/);
  assert.match(route,/sameOrigin\(request\)/);
  assert.match(route,/validateConnection\(session\)/);
  assert.match(route,/scope\.journal/);
  assert.match(route,/reconciliationTestScope\(process\.env, upstreamBase\(\)\)/);
  const undoStart=route.indexOf('if (typeof input.action === "string" && input.action.startsWith("undo-"))');
  const undoEnd=route.indexOf('const existing = await stat(file)',undoStart);
  assert.ok(undoStart>0 && undoEnd>undoStart);
  const undo=route.slice(undoStart,undoEnd);
  assert.match(undo,/const digest = reconciliationUndoDigest\(process\.env\);\s*if \(!digest\) return apiError/);
  assert.match(undo,/handleRecordedUndo\(input, \{ scope, binding, secret, digest, observe:/);
  const applyStart=route.indexOf('const status = await executeFlagOnce(record, {',undoEnd);
  assert.ok(applyStart>undoEnd);
  const apply=route.slice(applyStart);
  assert.match(route,/revalidateFlagReview\(review/);
  assert.match(apply,/claim: saved => reserveFlagOperation/);
  assert.match(route,/input\.confirmed !== true/);
  const put=/send: async proposed => \(await client\.PUT\("\/v1\/transactions\/\{id\}", \{ params: \{ path: \{ id: proposed\.groupId \} \}, body: proposed\.body \}\)\)\.response\.status/g;
  assert.equal((undo.match(put)||[]).length,1);
  assert.equal((apply.match(put)||[]).length,1);
  // One gated call site per direction; no additional direct PUT call sites.
  assert.equal((route.match(/client\.PUT\(/g)||[]).length,2);
});
test('UI sends review identity, not candidate body; normal account page remains opt-in',()=>{const panel=read('components/features/accounts/reconciliation-apply.tsx'),preview=read('components/features/accounts/reconciliation-preview.tsx');assert.match(panel,/action: "confirm", reviewId: reviewed.reviewId, confirmed: true/);assert.match(panel,/action: "recover"/);assert.doesNotMatch(panel,/\.PUT\(|candidate\.body/);assert.match(preview,/flagTest && !demo && <ReconciliationApply/);});

test('post-write readback tolerates only undated endpoint clock drift',()=>{const r=createRecord();for(const endpoint of r.before.endpoints)endpoint.attributes.current_balance_date='2026-12-02T21:48:48+08:00';const a=applied(r);a.endpoints[1].attributes.current_balance_date='2026-12-02T21:48:49+08:00';assert.equal(observedOutcome(r,a),'applied');const b=structuredClone(r.before);b.endpoints[1].attributes.current_balance_date='2026-12-02T21:48:49+08:00';assert.equal(observedOutcome(r,b),'unchanged');a.dated[0].date='2025-06-29';assert.equal(observedOutcome(r,a),'uncertain');});
test('readback rejects endpoint amount or metadata changes accompanying clock drift',()=>{const r=createRecord();r.before.endpoints[1].attributes.current_balance_date='2026-12-02T21:48:48+08:00';for(const edit of [a=>a.endpoints[1].attributes.current_balance='101',a=>a.endpoints[1].attributes.name='new name',a=>delete a.endpoints[1].attributes.current_balance_date]){const a=applied(r);a.endpoints[1].attributes.current_balance_date='2026-12-02T21:48:49+08:00';edit(a);assert.equal(observedOutcome(r,a),'uncertain');}});
