// Real process termination, synthetic backend only. No live calls or real evidence.
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { fork, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const worker = join(root, 'integration/reconciliation-batch-restart-worker.mjs');
let compiled;
before(async () => {
  compiled = await mkdtemp(join(tmpdir(), 'ledgerly-restart-compile-'));
  const c = spawnSync(process.execPath, [require.resolve('typescript/bin/tsc'), '--target', 'ES2022', '--module', 'commonjs', '--moduleResolution', 'node', '--strict', '--skipLibCheck', '--esModuleInterop', '--types', 'node', '--rootDir', root, '--outDir', compiled, join(root, 'lib/firefly/reconciliation-batch-execution.ts')], { cwd: root, encoding: 'utf8', timeout: 120000 });
  assert.equal(c.status, 0, c.stdout + c.stderr);
  await writeFile(join(compiled, 'package.json'), '{"type":"commonjs"}');
});
after(async () => { if (compiled) await rm(compiled, { recursive: true, force: true }); });
function invoke(directory, command, options = {}) {
  return new Promise((resolve, reject) => {
    // Deliberately do not inherit token/URL/approval environment variables.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(PATH|SystemRoot|WINDIR|TEMP|TMP|HOME|USERPROFILE)$/i.test(k)));
    const child = fork(worker, [], { env, execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    let message, killed = false;
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('Subprocess timeout')); }, 20000);
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('message', value => {
      message = value;
      if (value.kind === 'checkpoint') killed = child.kill('SIGKILL');
    });
    child.on('exit', (code, signal) => {
      clearTimeout(timer);
      try {
        if (options.crashAt) {
          assert.equal(message?.kind, 'checkpoint'); assert.equal(killed, true); assert.ok(code !== 0 || signal);
          assert.equal(message.group, options.crashAt); assert.equal(message.phase, options.crashPhase);
          resolve(message.operationId);
        } else { assert.equal(message?.kind, 'result', message?.message); assert.equal(code, 0); resolve(message.result); }
      } catch (e) { reject(e); }
    });
    child.send({ compiled, directory, command, ...options });
  });
}
async function fixture(fn) {
  const directory = await mkdtemp(join(tmpdir(), 'ledgerly-restart-case-'));
  try {
    await mkdir(join(directory, 'store'));
    const a = JSON.parse(await readFile(join(root, 'tests/fixtures/reconciliation-flag-group.json'), 'utf8'));
    const b = structuredClone(a); b.id = '32'; b.attributes.transactions.forEach((r, i) => { r.transaction_journal_id = String(13+i); });
    const groups = [a,b], range = { start: '2025-06-01', end: '2025-06-30' }, today = '2025-07-01', accountId = '22', currencyCode = 'PHP';
    const endpoints = ['source','destination'].map(side => { const r = a.attributes.transactions[0]; return { id: r[`${side}_id`], attributes: { name: r[`${side}_name`], type: 'asset', active: true, object_has_currency_setting: true, currency_id: r.currency_id, currency_code: currencyCode, currency_decimal_places: 2 } }; });
    const snapshot = { complete: true, accountId, userId: '1', userGroupId: '1', range, today, opening: { accountId, day: '2025-05-31', currencyCode, amount: '25' }, closing: { accountId, day: range.end, currencyCode, amount: '225' }, groups, endpoints, associations: groups.map(g => ({ groupId: g.id, goalEvents: { complete: true, ids: [] }, journalLinks: g.attributes.transactions.map(r => ({ journalId: r.transaction_journal_id, complete: true, ids: [] })) })) };
    const request = { accountId, range, today, statementEndingBalance: '145', selectedJournalIds: ['11','13'] };
    await writeFile(join(directory, 'mock.json'), JSON.stringify({ snapshot, request, calls: [] }));
    await invoke(directory, 'provision');
    await fn(directory);
  } finally { await rm(directory, { recursive: true, force: true }); }
}
const state = async dir => JSON.parse(await readFile(join(dir, 'mock.json'), 'utf8'));
const flags = s => s.snapshot.groups.map(g => g.attributes.transactions.map(r => r.reconciled));
async function evidence(dir) { const store = join(dir, 'store'); return Promise.all((await readdir(store)).sort().map(async name => [name, (await readFile(join(store,name))).toString('hex')])); }
for (const group of ['31','32']) for (const phase of ['before-mutation','after-mutation']) test(`killed Apply process ${phase} on group ${group} fails closed`, async () => fixture(async dir => {
  const op = await invoke(dir, 'apply', { crashAt: group, crashPhase: phase });
  const before = await state(dir), saved = await evidence(dir);
  assert.ok(saved.some(([name]) => name === 'execution.lock'));
  assert.deepEqual(before.calls, group === '31' ? (phase === 'before-mutation' ? [] : ['31']) : (phase === 'before-mutation' ? ['31'] : ['31','32']));
  const recovery = await invoke(dir, 'recover', { operationId: op });
  assert.equal(recovery.progress.status, 'blocked'); assert.equal(recovery.completeAndCurrent, false);
  assert.equal(recovery.lastReservedObservation, phase === 'before-mutation' ? 'unchanged' : 'expected');
  assert.deepEqual(recovery.progress.rows.map(r => r.status), group === '31' ? ['uncertain','not-attempted'] : ['verified','uncertain']);
  await invoke(dir, 'blocked-undo', { operationId: op });
  await invoke(dir, 'blocked-confirm');
  assert.deepEqual(await state(dir), before); assert.deepEqual(await evidence(dir), saved);
}));
test('completed Apply survives worker exit and separate process executes recorded Undo', async () => fixture(async dir => {
  const a = await invoke(dir,'apply'); assert.equal(a.status,'complete');
  assert.deepEqual(flags(await state(dir)), [[true,false],[true,false]]);
  assert.equal((await invoke(dir,'recover',{operationId:a.operationId})).completeAndCurrent,true);
  const u = await invoke(dir,'undo',{operationId:a.operationId}); assert.equal(u.status,'complete'); assert.notEqual(a.operationId,u.operationId);
  const s = await state(dir); assert.deepEqual(s.calls,['31','32','31','32']); assert.deepEqual(flags(s),[[false,false],[false,false]]);
  assert.equal((await invoke(dir,'recover',{operationId:u.operationId})).completeAndCurrent,true);
}));
test('killed recorded Undo process cannot replay or change original Apply evidence', async () => fixture(async dir => {
  const a = await invoke(dir,'apply'); assert.equal(a.status,'complete');
  const original = (await evidence(dir)).filter(([name]) => name.startsWith(`batch-${a.operationId}-`));
  const op = await invoke(dir,'undo',{operationId:a.operationId,crashAt:'31',crashPhase:'after-mutation'});
  const before = await state(dir), saved = await evidence(dir);
  assert.deepEqual(before.calls,['31','32','31']); assert.deepEqual(flags(before),[[false,false],[true,false]]);
  const recovery = await invoke(dir,'recover',{operationId:op}); assert.equal(recovery.progress.status,'blocked'); assert.equal(recovery.lastReservedObservation,'expected');
  await invoke(dir,'blocked-undo',{operationId:a.operationId}); await invoke(dir,'blocked-confirm');
  assert.deepEqual(await state(dir),before); assert.deepEqual(await evidence(dir),saved);
  assert.deepEqual(saved.filter(([name])=>name.startsWith(`batch-${a.operationId}-`)),original);
}));
