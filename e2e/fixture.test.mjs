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

 test('concurrent bill note control is authorized and isolated', async t=>{
  const fixture=await startFixture();t.after(()=>fixture.close());
  const controlHeaders={'x-fixture-control':fixture.control,'Content-Type':'application/json'};
  const state=async()=> (await (await fetch(`${fixture.url}/__test/state`,{headers:controlHeaders})).json());
  const before=await state(); const original=before.bills[0];
  const call=headers=>fetch(`${fixture.url}/__test/bill-note`,{method:'POST',headers,body:JSON.stringify({id:original.id,notes:'Newer synthetic note'})});
  assert.equal((await call({'Content-Type':'application/json'})).status,403);
  assert.equal((await call(controlHeaders)).status,204);
  const after=await state(); assert.deepEqual(after.bills,[{...original,attributes:{...original.attributes,notes:'Newer synthetic note'}},...before.bills.slice(1)]);
});


test('optional-field rejection names the requested note field without storing a transaction',async t=>{
  const fixture=await startFixture();t.after(()=>fixture.close());
  const json={'Content-Type':'application/json'};
  const control=await fetch(`${fixture.url}/__test/fail`,{method:'POST',headers:{...json,'x-fixture-control':fixture.control},body:JSON.stringify({method:'POST',path:'transactions',field:'transactions.0.notes'})});
  assert.equal(control.status,204);
  const result=await fetch(`${fixture.url}/api/v1/transactions`,{method:'POST',headers:{...json,Authorization:`Bearer ${fixture.token}`},body:JSON.stringify({transactions:[]})});
  assert.equal(result.status,422);
  assert.deepEqual(Object.keys((await result.json()).errors),['transactions.0.notes']);
  const state=await (await fetch(`${fixture.url}/__test/state`,{headers:{'x-fixture-control':fixture.control}})).json();
  assert.equal(state.transactions.length,0);
});

test('transaction status controls seed protected entries and change a marker independently of writes',async t=>{
  const fixture=await startFixture();t.after(()=>fixture.close());
  const headers={'x-fixture-control':fixture.control,'Content-Type':'application/json'};
  const control=(data)=>fetch(`${fixture.url}/__test/transaction-status`,{method:'POST',headers,body:JSON.stringify(data)});
  const state=async()=>(await fetch(`${fixture.url}/__test/state`,{headers})).json();
  assert.equal((await control({})).status,204);
  const before=await state();assert.equal(before.transactions.length,6);assert.equal(before.transactions[0].attributes.transactions[1].reconciled,true);
  assert.equal(before.transactions.find(g=>g.id==='9006').attributes.transactions[0].reconciled,false);
  assert.equal((await control({reconcileId:'9006'})).status,204);
  const after=await state();assert.equal(after.transactions.find(g=>g.id==='9006').attributes.transactions[0].reconciled,true);assert.deepEqual(after.writes,before.writes);
});

test('journal link fixture preserves group/split identity and deletes only the link',async t=>{
  const fixture=await startFixture();t.after(()=>fixture.close());
  const headers={Authorization:`Bearer ${fixture.token}`,'Content-Type':'application/json'};
  const call=(path,method='GET',body)=>fetch(`${fixture.url}/api/v1/${path}`,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
  const tx=(description)=>({type:'withdrawal',description,date:'2025-06-15',amount:'1.00',currency_code:'USD',source_id:'1',destination_id:'4'});
  const first=(await (await call('transactions','POST',{group_title:'Two splits',transactions:[tx('First'),tx('Sibling')]})).json()).data;
  const second=(await (await call('transactions','POST',{transactions:[tx('Second')]})).json()).data;
  const [inward,sibling]=first.attributes.transactions.map(s=>s.transaction_journal_id),outward=second.attributes.transactions[0].transaction_journal_id;
  const before=await (await call('transactions?limit=50&page=1')).json();assert.equal(before.data.length,2);assert.equal(before.meta.pagination.total,3);
  assert.equal((await call('transaction-links','POST',{link_type_id:'3',inward_id:first.id,outward_id:second.id})).status,422);
  const link=(await (await call('transaction-links','POST',{link_type_id:'3',inward_id:inward,outward_id:outward,notes:'Link note'})).json()).data;
  for(const id of [inward,outward])assert.deepEqual((await (await call(`transaction-journals/${id}/links`)).json()).data,[link]);
  assert.equal((await (await call(`transaction-journals/${sibling}/links`)).json()).data.length,0);
  assert.equal((await call(`transaction-links/${link.id}`,'DELETE')).status,204);
  assert.equal((await call(`transaction-links/${link.id}`)).status,404);
  assert.deepEqual(await (await call('transactions?limit=50&page=1')).json(),before);
});

test('goal-linked fixture transfer produces one matching event and preserves allocation on amount edit',async t=>{
 const f=await startFixture();t.after(()=>f.close());
 const call=(path,method='GET',data)=>fetch(`${f.url}/api/v1/${path}`,{method,headers:{Authorization:`Bearer ${f.token}`,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});
 const r=await call('transactions','POST',{transactions:[{type:'transfer',description:'Synthetic goal transfer',date:'2026-11-20',amount:'12.34',currency_code:'USD',source_id:'1',destination_id:'2',piggy_bank_id:1}]});assert.equal(r.status,200);
 const group=(await r.json()).data;const journal=group.attributes.transactions[0].transaction_journal_id;
 const events=(await (await call(`transactions/${group.id}/piggy-bank-events`)).json()).data;
 assert.equal(events.length,1);assert.equal(events[0].attributes.transaction_journal_id,journal);
 assert.deepEqual((await (await call('piggy-banks/1/events')).json()).data,events);
 assert.equal((await (await call('piggy-banks/1')).json()).data.attributes.current_amount,'1512.34');
 assert.equal((await call(`transactions/${group.id}`,'PUT',{transactions:[{transaction_journal_id:journal,amount:'20.00'}]})).status,200);
 assert.equal((await (await call('piggy-banks/1')).json()).data.attributes.current_amount,'1512.34');
});

test('explicit account ID reassigns both splits despite their previous account names',async t=>{
  const f=await startFixture();t.after(()=>f.close());
  const call=(path,method='GET',data)=>fetch(`${f.url}/api/v1/${path}`,{method,headers:{Authorization:`Bearer ${f.token}`,'Content-Type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)})});
  const split=(description,amount)=>({type:'withdrawal',description,amount,currency_code:'USD',date:'2026-11-20',source_id:'1',destination_name:'Groceries and retail',tags:['bulk-reviewed'],notes:'Keep'});
  const create=await call('transactions','POST',{group_title:'Bulk example group',transactions:[split('Bulk visible entry','12.34'),split('Hidden bulk sibling','5.67')]});
  assert.equal(create.status,200);
  const group=(await create.json()).data;
  const before=group.attributes.transactions;
  assert.ok(before.every(s=>s.destination_id==='4'&&s.destination_name==='Groceries and retail'));
  const update=await call(`transactions/${group.id}`,'PUT',{group_title:group.attributes.group_title,apply_rules:false,fire_webhooks:false,transactions:before.map(s=>({transaction_journal_id:s.transaction_journal_id,source_id:'1',destination_id:'5'}))});
  assert.equal(update.status,200);
  const saved=(await (await call(`transactions/${group.id}`)).json()).data;
  assert.deepEqual(saved,{...group,attributes:{...group.attributes,transactions:before.map(s=>({...s,destination_id:'5',destination_name:'Service providers'}))}});
  // A subsequent name-based edit must also take precedence over the stored ID.
  const rename=await call(`transactions/${group.id}`,'PUT',{group_title:group.attributes.group_title,transactions:before.map(s=>({transaction_journal_id:s.transaction_journal_id,destination_name:'Groceries and retail'}))});
  assert.equal(rename.status,200);
  assert.deepEqual((await (await call(`transactions/${group.id}`)).json()).data,group);
});

// Test the scenario provider separately from the browser: explicit dated values,
// journal totals, pagination, failure isolation and reset must be deterministic.
test('statement fixture split and non-primary account retain exact native-currency fields', async t => {
  const f = await startFixture(); t.after(() => f.close());
  const headers = { Authorization: `Bearer ${f.token}`, 'Content-Type': 'application/json' };
  const control = (scenario) => fetch(`${f.url}/__test/reconciliation`, { method: 'POST', headers: { 'x-fixture-control': f.control, 'Content-Type': 'application/json' }, body: JSON.stringify({ scenario }) });
  const get = async path => { const r = await fetch(`${f.url}/api/v1/${path}`, { headers }); assert.equal(r.status, 200); return r.json(); };
  for (const [scenario, id, code, amounts, closing] of [['split','1','USD',['60.00','40.00'],'100.00'], ['php','90','PHP',['20.00'],'20.00']]) {
    assert.equal((await control(scenario)).status,204);
    const start = (await get(`accounts/${id}?date=2025-05-31`)).data.attributes;
    const end = (await get(`accounts/${id}?date=2025-06-30`)).data.attributes;
    assert.equal(start.current_balance,'0.00'); assert.equal(start.current_balance_date,'2025-05-31'); assert.equal(end.current_balance,closing); assert.equal(end.currency_code,code);
    const response = await get(`accounts/${id}/transactions?start=2025-06-01&end=2025-06-30&type=all&page=1&limit=50`);
    const journals = response.data.flatMap(g => g.attributes.transactions);
    assert.equal(response.meta.pagination.total,amounts.length);
    assert.deepEqual(journals.map(j => j.amount),amounts);
    assert.ok(journals.every(j => j.reconciled === false && j.currency_code === code && j.destination_id === id && j.foreign_amount === null));
  }
  const s = await (await fetch(`${f.url}/__test/state`, { headers: { 'x-fixture-control': f.control } })).json();
  assert.deepEqual(s.writes, []); assert.equal(s.statement.requests.length,1);
});
test('statement fixture pagination and malformed completeness are explicit', async t => {
  const f = await startFixture(); t.after(() => f.close());
  const control = scenario => fetch(`${f.url}/__test/reconciliation`, { method:'POST', headers:{'x-fixture-control':f.control,'Content-Type':'application/json'}, body:JSON.stringify({scenario}) });
  const get = page => fetch(`${f.url}/api/v1/accounts/1/transactions?start=2025-06-01&end=2025-06-30&type=all&limit=50&page=${page}`, {headers:{Authorization:`Bearer ${f.token}`}});
  assert.equal((await control('pagination')).status,204);
  const first = await (await get(1)).json(), second = await (await get(2)).json();
  assert.equal(first.data.length,50); assert.equal(second.data.length,1); assert.equal(first.meta.pagination.total,51); assert.equal(second.meta.pagination.total_pages,2);
  assert.equal(new Set([...first.data,...second.data].flatMap(g=>g.attributes.transactions.map(j=>j.transaction_journal_id))).size,51);
  assert.equal((await control('incomplete')).status,204);
  const bad = await (await get(1)).json(); assert.equal(bad.meta.pagination.total,3); assert.equal(bad.data.flatMap(g=>g.attributes.transactions).length,2);
  assert.equal((await control('empty')).status,204);
  const empty = await (await get(1)).json(); assert.equal(empty.meta.pagination.total,0); assert.deepEqual(empty.data,[]);
});
test('statement fixture unsupported rows, read failure, archive, auth and reset', async t => {
  const f = await startFixture(); t.after(() => f.close());
  const controlHeaders = {'x-fixture-control':f.control,'Content-Type':'application/json'};
  const control = scenario => fetch(`${f.url}/__test/reconciliation`,{method:'POST',headers:controlHeaders,body:JSON.stringify({scenario})});
  const get = path => fetch(`${f.url}/api/v1/${path}`,{headers:{Authorization:`Bearer ${f.token}`}});
  const path = 'accounts/1/transactions?start=2025-06-01&end=2025-06-30&type=all&limit=50&page=1';
  assert.equal((await fetch(`${f.url}/__test/reconciliation`,{method:'POST',body:'{}'})).status,403);
  assert.equal((await control('unsupported')).status,204);
  const unsupported = await (await get(path)).json(); assert.equal(unsupported.data[0].attributes.transactions[1].reconciled,true);
  assert.equal((await control('failed')).status,204); assert.equal((await get(path)).status,503);
  assert.equal((await control('archived')).status,204); assert.equal((await (await get('accounts/1')).json()).data.attributes.active,false);
  assert.equal((await fetch(`${f.url}/__test/reset`,{method:'POST',headers:controlHeaders})).status,204);
  const s = await (await fetch(`${f.url}/__test/state`,{headers:controlHeaders})).json(); assert.equal(s.statement,undefined); assert.deepEqual(s.transactions,[]); assert.deepEqual(s.writes,[]);
});

// A synthetic replay of PR.1-R3, not a new Firefly contract test.
test('cash fallback creates one internal peer and metadata edits keep its identity', async t => {
  const fixture=await startFixture();t.after(()=>fixture.close());
  const headers={Authorization:`Bearer ${fixture.token}`,'Content-Type':'application/json'};
  const call=async(path,method,body)=>{const r=await fetch(`${fixture.url}/api/v1/${path}`,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});assert.equal(r.status,200);return (await r.json()).data;};
  const base={date:'2026-12-07T12:00:00+08:00',amount:'20.00',currency_code:'USD',description:'Cash fixture'};
  const deposit=await call('transactions','POST',{transactions:[{...base,type:'deposit',destination_id:'1',source_name:''}]});
  const cash=deposit.attributes.transactions[0];assert.equal(cash.source_type,'Cash account');assert.ok(cash.source_id);
  const withdrawal=await call('transactions','POST',{transactions:[{...base,type:'withdrawal',source_id:'1',destination_name:''}]});
  const w=withdrawal.attributes.transactions[0];assert.equal(w.destination_id,cash.source_id);
  await call(`transactions/${withdrawal.id}`,'PUT',{transactions:[{transaction_journal_id:w.transaction_journal_id,description:'Changed'}]});
  const saved=await call(`transactions/${withdrawal.id}`,'GET');assert.equal(saved.attributes.transactions[0].destination_id,cash.source_id);
  const accounts=await call('accounts?type=all','GET');assert.equal(accounts.filter(a=>a.attributes.type==='cash').length,1);
});
