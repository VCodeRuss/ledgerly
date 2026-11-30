import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startFixture } from './fixture.mjs';

test('isolated fixture enforces credentials, stores decimal strings, rejects and resets writes', async t => {
  let restarted = false;
  const fixture = await startFixture(async () => { restarted = true; });
  t.after(() => fixture.close());
  const headers = { Authorization: `Bearer ${fixture.token}`, 'Content-Type': 'application/json' };
  const controlHeaders = { 'x-fixture-control': fixture.control, 'Content-Type': 'application/json' };
  const call = (path, method = 'GET', data, h = headers) => fetch(`${fixture.url}${path}`, { method, headers: h, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const state = async () => (await call('/__test/state', 'GET', undefined, controlHeaders)).json();
  const control = (name, data) => call(`/__test/${name}`, 'POST', data, controlHeaders);
  assert.equal((await call('/api/v1/about', 'GET', undefined, {})).status, 401);
  assert.equal((await call('/__test/state')).status, 403);
  assert.equal((await call('/api/v1/about')).status, 200);
  assert.equal((await call('/api/v1/unknown')).status, 404);
  assert.deepEqual((await state()).requests, [
    { method: 'GET', path: '/api/v1/about' }, // failed authorization is still recorded
    { method: 'GET', path: '/api/v1/about' },
    { method: 'GET', path: '/api/v1/unknown' }, // upstream 404 is still recorded
  ]);
  const body = { transactions: [{ type: 'transfer', date: '2026-11-20', description: 'Synthetic transfer', amount: '10.25', currency_code: 'USD', source_id: '1', destination_id: '90', foreign_currency_code: 'PHP', foreign_amount: '600.75' }] };
  const created = await call('/api/v1/transactions', 'POST', body);
  assert.equal(created.status, 200);
  const saved = (await created.json()).data;
  assert.equal(saved.attributes.transactions[0].foreign_amount, '600.75');
  const before = await state();
  assert.equal((await control('fail', { method: 'PUT', path: `transactions/${saved.id}` })).status, 204);
  const patch = { transactions: [{ transaction_journal_id: saved.attributes.transactions[0].transaction_journal_id, foreign_amount: '601.25' }] };
  assert.equal((await call(`/api/v1/transactions/${saved.id}`, 'PUT', patch)).status, 422);
  assert.deepEqual((await state()).transactions, before.transactions);
  assert.equal((await call(`/api/v1/transactions/${saved.id}`, 'PUT', patch)).status, 200);
  assert.equal((await state()).transactions[0].attributes.transactions[0].foreign_amount, '601.25');
  assert.equal((await control('restart')).status, 204);
  assert.equal(restarted, true);
  assert.equal((await state()).transactions.length, 1);
  assert.equal((await control('conversion')).status, 204);
  assert.equal((await (await call('/api/v1/preferences/convert_to_primary')).json()).data.attributes.data, true);
  assert.equal((await control('reset', { phpDisabled: true })).status, 204);
  assert.equal((await state()).transactions.length, 0);
  assert.equal((await state()).currencies.find(c => c.attributes.code === 'PHP').attributes.enabled, false);
  assert.equal((await call('/api/v1/currencies/PHP/enable', 'POST')).status, 204);
  assert.equal((await call('/api/v1/currencies/PHP/primary', 'POST')).status, 204);
  assert.equal((await state()).currencies.find(c => c.attributes.primary).attributes.code, 'PHP');
});

test('fixture CRUD and linked subscription reads are local and isolated', async t => {
  const fixture = await startFixture();
  t.after(() => fixture.close());
  const headers = { Authorization: `Bearer ${fixture.token}`, 'Content-Type': 'application/json' };
  const call = (path, method = 'GET', body) => fetch(`${fixture.url}/api/v1/${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const b = await (await call('budgets', 'POST', { name: 'Synthetic budget', active: true })).json();
  const budget = b.data.id;
  const l = await (await call(`budgets/${budget}/limits`, 'POST', { amount: '10.25', currency_code: 'USD', start: '2026-11-01', end: '2026-11-30' })).json();
  const limit = l.data.id;
  assert.equal((await call(`budgets/${budget}/limits/${limit}`, 'PUT', { amount: '12.50' })).status, 200);
  assert.equal((await (await call(`budgets/${budget}/limits/${limit}`)).json()).data.attributes.amount, '12.50');
  assert.equal((await call(`budgets/${budget}/limits/${limit}`, 'DELETE')).status, 204);
  assert.equal((await call(`budgets/${budget}`, 'DELETE')).status, 204);
  const created = await (await call('transactions', 'POST', { transactions: [{ type: 'withdrawal', description: 'Synthetic payment', date: '2026-11-20', amount: '12.34', currency_code: 'USD', source_id: '1', destination_id: '4', bill_id: '1' }] })).json();
  assert.equal((await (await call('bills/1/transactions')).json()).data.length, 1);
  const group = created.data;
  assert.equal((await call(`transactions/${group.id}`, 'PUT', { transactions: [{ transaction_journal_id: group.attributes.transactions[0].transaction_journal_id, bill_id: null }] })).status, 200);
  assert.equal((await (await call('bills/1/transactions')).json()).data.length, 0);
  assert.equal((await (await call('transactions')).json()).data.length, 1);
});


test('account activity fixture models strict upstream query dates', async t => {
  const fixture = await startFixture();
  t.after(() => fixture.close());
  const headers = { Authorization: `Bearer ${fixture.token}` };
  const call = query => fetch(`${fixture.url}/api/v1/accounts/1/transactions?${query}`, {headers});
  assert.equal((await call('start=2025-01-02&end=2025-01-02')).status, 422);
  assert.equal((await call('start=2025-01-02&end=2025-01-03')).status, 200);
});


test('account status filter is applied before fixture pagination', async t => {
  const fixture=await startFixture(); t.after(()=>fixture.close());
  const headers={Authorization:`Bearer ${fixture.token}`};
  const call=async query=>(await (await fetch(`${fixture.url}/api/v1/accounts?${query}`,{headers})).json()).data;
  const rows=await call('limit=100');
  for(const active of [true,false])assert.deepEqual(await call(`active=${active}&limit=100`),rows.filter(a=>a.attributes.active===active));
});

test('dated account fixture never substitutes the current balance for an unknown date', async t => {
  const fixture=await startFixture();t.after(()=>fixture.close());
  const headers={Authorization:`Bearer ${fixture.token}`};
  const call=async query=>(await (await fetch(`${fixture.url}/api/v1/accounts/1${query}`,{headers})).json()).data.attributes;
  assert.equal((await call('?date=2026-11-20')).current_balance,'8718.03');
  assert.equal((await call('?date=2026-11-20')).current_balance_date,'2026-11-20');
  assert.equal((await call('?date=2000-01-01')).current_balance,null);
  assert.equal((await call('')).current_balance,'8652.78');
});
