// Test-only subprocess. No Firefly client, token, URL or network transport.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const owner = 'a'.repeat(64);
async function run({ compiled, directory, command, operationId, crashAt, crashPhase }) {
  const { createBatchExecution } = require(join(compiled, 'lib/firefly/reconciliation-batch-execution.js'));
  const { provisionBatchStore } = require(join(compiled, 'lib/firefly/reconciliation-batch-store.js'));
  const config = { directory: join(directory, 'store'), secret: 'c'.repeat(64), storeId: '11111111-1111-4111-8111-111111111111' };
  const path = join(directory, 'mock.json');
  const read = async () => JSON.parse(await readFile(path, 'utf8'));
  let currentOperation;
  const halt = async (group, phase) => {
    if (group !== crashAt || phase !== crashPhase) return;
    // Parent kills this process only after it receives the checkpoint. IPC
    // stays open; no finally block can clean up the real execution lock.
    process.send({ kind: 'checkpoint', group, phase, operationId: currentOperation });
    await new Promise(() => {});
  };
  const engine = createBatchExecution(config, {
    read: async () => (await read()).snapshot,
    send: async (_owner, candidate) => {
      await halt(candidate.groupId, 'before-mutation');
      const state = await read();
      const group = state.snapshot.groups.find(g => g.id === candidate.groupId);
      assert.ok(group);
      for (const row of group.attributes.transactions) {
        const next = candidate.body.transactions.find(j => j.transaction_journal_id === row.transaction_journal_id);
        assert.ok(next);
        row.reconciled = next.reconciled;
      }
      group.attributes.updated_at = '2025-06-17T12:00:00+08:00';
      state.calls.push(candidate.groupId);
      await writeFile(path, JSON.stringify(state), { flush: true });
      await halt(candidate.groupId, 'after-mutation');
    },
  });
  if (command === 'provision') { await provisionBatchStore(config); return true; }
  if (command === 'recover') return engine.recover(owner, operationId);
  if (command === 'blocked-undo') { await assert.rejects(engine.reviewUndo(owner, operationId)); return true; }
  if (command === 'blocked-confirm') {
    const { snapshot, request } = await read();
    // Select only still-uncleared journals so the review itself is valid.
    const selected = snapshot.groups.flatMap(g => g.attributes.transactions.filter(r => !r.reconciled).map(r => r.transaction_journal_id));
    const ending = snapshot.closing.amount;
    const review = await engine.reviewApply(owner, snapshot, { ...request, selectedJournalIds: selected, statementEndingBalance: ending });
    await assert.rejects(engine.confirm(owner, review.token));
    return true;
  }
  const { snapshot, request } = await read();
  const review = command === 'undo' ? await engine.reviewUndo(owner, operationId) : await engine.reviewApply(owner, snapshot, request);
  currentOperation = review.operationId;
  return engine.confirm(owner, review.token);
}
process.once('message', async args => {
  try { const result = await run(args); process.send({ kind: 'result', result }, () => process.disconnect()); }
  catch (error) { process.send({ kind: 'error', message: String(error.stack ?? error) }, () => { process.exitCode = 1; process.disconnect(); }); }
});
