// Test actual dependency-free TypeScript helpers; browser behavior remains an E2E gate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
function compile(source) {
  const out = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true });
  assert.equal(out.diagnostics.length, 0);
  return `data:text/javascript;base64,${Buffer.from(out.outputText).toString('base64')}`;
}
const dateModule = compile(read('lib/firefly/calendar-date.ts'));
const { validStatementEnding, statementInputProblem, needsExactDisplay, nativeReconciliationHref, statementPageSize } = await import(compile(read('lib/firefly/reconciliation-view.ts').replace('"./calendar-date"', JSON.stringify(dateModule))));
const range = {start:'2025-06-01',end:'2025-06-30'}, today='2026-12-02';
const base='https://finance.example.invalid/firefly';
const href=(url=base, id='406', dates=range)=>nativeReconciliationHref(url,id,dates,today);

test('accepts explicit signed decimal strings, retaining large amounts',()=>{
  for(const value of ['0','0.00','-0.01','9007199254740993.123','100.000000000000']) assert.equal(validStatementEnding(value),true,value);
});
test('rejects blank, exponent, grouped, malformed and excessive statement inputs',()=>{
  for(const value of ['',' ',' 1','1 ','1,000','1,2','1e3','NaN','Infinity','-','+1','.1','1.','1\n','0'.repeat(101)]) assert.equal(validStatementEnding(value),false,JSON.stringify(value));
  assert.equal(validStatementEnding('1'.repeat(100)),true);
});
test('requires an explicit statement amount and a supported inclusive range',()=>{
  assert.equal(statementInputProblem(range,today,'100.00'),null);
  assert.equal(statementInputProblem({start:range.end,end:range.end},today,'0'),null);
  assert.match(statementInputProblem(range,today,''),/decimal amount/);
});
test('rejects reversed, impossible, too early and future dates',()=>{
  for(const dates of [{start:range.end,end:range.start},{start:'2025-02-30',end:range.end},{start:'1970-01-03',end:range.end},{start:range.start,end:'2026-12-03'}]) assert.match(statementInputProblem(dates,today,'0'),/dates/);
});
test('normal currency presentation is permitted only for exact representable precision',()=>{
  for(const value of ['0','1.00','1.230000000000','-1.20']) assert.equal(needsExactDisplay(value,2),false,value);
  for(const value of ['0.001','-0.000001','1.234']) assert.equal(needsExactDisplay(value,2),true,value);
});
test('unknown and unsupported currency precision uses exact text',()=>{
  for(const places of [null,-1,21,1.5,NaN]) assert.equal(needsExactDisplay('0.01',places),true);
  assert.equal(needsExactDisplay('0.01',0),true);
});
test('native route preserves deployment prefix and uses only ID and exact dates',()=>{
  assert.equal(href(),`${base}/accounts/reconcile/406/index/2025-06-01/2025-06-30`);
  assert.equal(href(`${base}/`),href());
  assert.equal(href('http://127.0.0.1:18080'),'http://127.0.0.1:18080/accounts/reconcile/406/index/2025-06-01/2025-06-30');
  assert.equal(href(base,'406',{start:range.end,end:range.end}),`${base}/accounts/reconcile/406/index/2025-06-30/2025-06-30`);
});
test('native link rejects unsafe, API and credential-bearing bases',()=>{
  for(const url of [null,'','//host','javascript:alert(1)','https:host','https://user:password@host','https://host/?token=secret','https://host/#secret','https://host/a b','https://host/\\abc','https://host/%2f','https://host/api/v1','https://host//a']) assert.equal(href(url),null,String(url));
});
test('native link rejects invalid identity and invalid date ranges',()=>{
  for(const id of ['0','-1','01','1/2','1?x','abc','']) assert.equal(href(base,id),null,id);
  assert.equal(href(base,'1',{start:range.end,end:range.start}),null);
  assert.equal(href(base,'1',{start:range.start,end:'2026-12-03'}),null);
});
test('preview is demand-loaded and scoped to an active asset account',()=>{
  const source=read('components/features/accounts/account-detail.tsx');
  assert.match(source,/dynamic\(\(\) => import\("\.\/reconciliation-preview"\), \{ ssr: false/);
  assert.match(source,/account\.type === "asset" && account\.active === true/);
  assert.match(source,/canPreview && showReconciliation &&/);
});
test('read-only view uses journal identity, bounded rendering, and explicit reload',()=>{
  const source=read('components/features/accounts/reconciliation-preview.tsx');
  assert.equal(statementPageSize,50);
  assert.match(source,/valid\?\.rows\.slice\(pageIndex \* statementPageSize/);
  assert.match(source,/key=\{row\.journalId\}/);
  assert.match(source,/loadReconciliationStatement\(account\.id, range, today, controller\.signal\)/);
  assert.match(source,/reconciliationStatement\(\{ \.\.\.data, statementEndingBalance: ending, selectedJournalIds: selected \}\)/);
  assert.match(source,/active\.current\?\.abort\(\)/);
  assert.doesNotMatch(source,/\b(?:PUT|POST|DELETE|PATCH|useMutation|localStorage|sessionStorage)\b/);
});
test('native link is browser-only, suppressed in demo, and receives the configured public base only',()=>{
  const source=read('components/features/accounts/reconciliation-preview.tsx');
  const route=read('app/(workspace)/accounts/[id]/page.tsx');
  assert.match(source,/const nativeHref = !demo && !loading/);
  assert.match(source,/target="_blank" rel="noopener noreferrer"/);
  assert.match(route,/if \(!demo\) \{ try \{ nativeBase = publicBase\(\)/);
  assert.doesNotMatch(route,/credentials\(|token/);
});
