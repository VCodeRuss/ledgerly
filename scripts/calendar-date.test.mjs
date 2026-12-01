// Test the actual dependency-free TypeScript date module in isolated process timezones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
const source = readFileSync(new URL('../lib/firefly/calendar-date.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true });
assert.equal(output.diagnostics.length, 0);
const moduleUrl = `data:text/javascript;base64,${Buffer.from(output.outputText).toString('base64')}`;
const {validDay, shiftDay, validRange, calendarDay, inCalendarRange, accountActivityQueryPeriod, exactReportRange, billQueryRange, closingBalanceRange} = await import(moduleUrl);

test('calendar validity including leap years and four-digit year bounds', () => {
  for (const day of ['2024-02-29','2000-02-29','0001-01-01','9999-12-31']) assert.equal(validDay(day),true,day);
  for (const day of ['2025-02-29','1900-02-29','2025-02-30','2025-13-01','2025-00-01','2025-1-01','2025-01-01T00:00:00Z','0000-01-01','']) assert.equal(validDay(day),false,day);
});
test('calendar arithmetic across leap/month/year boundaries', () => {
  for(const [day,offset,expected] of [['2024-02-28',1,'2024-02-29'],['2024-02-29',1,'2024-03-01'],['2025-02-28',1,'2025-03-01'],['2025-12-31',1,'2026-01-01'],['2026-01-01',-1,'2025-12-31']]) assert.equal(shiftDay(day,offset),expected);
  assert.throws(()=>shiftDay('9999-12-31',1));assert.throws(()=>shiftDay('0001-01-01',-1));assert.throws(()=>shiftDay('2025-01-01',0.5));
});
test('account single-day workaround is separate from original selection', () => {
  const range = Object.freeze({start:'2025-12-31',end:'2025-12-31'});
  assert.deepEqual(accountActivityQueryPeriod(range),{start:'2025-12-31',end:'2026-01-01'});
  assert.deepEqual(range,{start:'2025-12-31',end:'2025-12-31'});
  const multi={start:'2025-12-30',end:'2026-01-01'};assert.strictEqual(accountActivityQueryPeriod(multi),multi);
  assert.equal(accountActivityQueryPeriod(),undefined);assert.throws(()=>accountActivityQueryPeriod({start:'2025-02-30',end:'2025-03-01'}));
  assert.deepEqual(accountActivityQueryPeriod({start:'9999-12-31',end:'9999-12-31'}),{start:'9999-12-30',end:'9999-12-31'});
});
test('inclusive split filtering retains reported calendar dates, not UTC instants', () => {
  const range={start:'2025-12-31',end:'2025-12-31'};
  const rows=['2025-12-30T23:59:59-05:00','2025-12-31T00:00:00+08:00','2025-12-31T23:59:59Z','2025-12-31T23:59:59-05:00','2026-01-01T00:00:00+08:00'];
  assert.deepEqual(rows.filter(d=>inCalendarRange(d,range)),rows.slice(1,4));
  assert.equal(calendarDay(rows[1]),'2025-12-31');assert.equal(inCalendarRange(rows[0],{start:'',end:'2025-12-30'}),true);
  assert.equal(validRange({start:'2026-01-01',end:'2025-12-31'}),false);
});
test('exact report range is never widened; closing balances use separate helper', () => {
  const range={start:'2025-12-31',end:'2025-12-31'};
  assert.strictEqual(exactReportRange(range,'2026-01-01'),range);
  assert.deepEqual(closingBalanceRange(range.end),{start:'2025-12-30',end:'2025-12-31'});
  assert.throws(()=>exactReportRange(range,'2025-12-30'));
  assert.throws(()=>exactReportRange({start:'1970-01-03',end:'1970-01-04'},'2026-01-01'));
  assert.throws(()=>exactReportRange({start:'2025-02-30',end:'2025-03-01'},'2026-01-01'));
});
test('bill ranges reject equal and reversed boundaries, keep valid ranges exact', () => {
  const range={start:'2025-12-31',end:'2026-01-01'};
  assert.strictEqual(billQueryRange(range),range);
  assert.throws(()=>billQueryRange({start:range.start,end:range.start}));
  assert.throws(()=>billQueryRange({start:range.end,end:range.start}));
});
for (const [zone,expected] of [['UTC','2025-12-31'],['Asia/Manila','2026-01-01'],['America/New_York','2025-12-31']]) {
  test(`local period day and offset-independent date math: ${zone}`, () => {
    const code = `import assert from 'node:assert/strict'; import {localDay,shiftDay,inCalendarRange} from ${JSON.stringify(moduleUrl)};\nassert.equal(localDay(new Date('2025-12-31T20:00:00Z')),${JSON.stringify(expected)}); assert.equal(shiftDay('2025-12-31',1),'2026-01-01'); assert.equal(shiftDay('2025-03-09',1),'2025-03-10'); assert.equal(shiftDay('2025-11-02',1),'2025-11-03'); assert.equal(inCalendarRange('2025-12-31T23:59:59-05:00',{start:'2025-12-31',end:'2025-12-31'}),true);`;
    execFileSync(process.execPath,['--input-type=module','-e',code],{env:{...process.env,TZ:zone},stdio:'pipe'});
  });
}
