import { test, expect } from '@playwright/test';
const live = process.env.E2E_LIVE;
const secureOrigin = process.env.E2E_HTTPS;
const demo = process.env.E2E_DEMO;
const fixture = process.env.E2E_FIXTURE;
const auth = { 'x-fixture-control': process.env.E2E_CONTROL };
async function control(request, name, data) {
  const response = await request.post(`${fixture}/__test/${name}`, { headers: auth, data });
  expect(response.status()).toBe(204);
}
async function state(request) {
  const response = await request.get(`${fixture}/__test/state`, { headers: auth });
  expect(response.ok()).toBeTruthy();
  return response.json();
}
async function connect(page, token = process.env.E2E_TOKEN) {
  await page.goto(live);
  await page.getByLabel('Firefly III URL').fill(fixture);
  await page.getByLabel('Personal Access Token').fill(token);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  if (token === process.env.E2E_TOKEN) await expect(page).toHaveURL(`${live}/dashboard`);
}
async function go(page, path, heading) {
  await page.goto(`${live}/${path}`);
  await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
}
async function editor(page) {
  await page.getByRole('button', { name: 'Add transaction', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add transaction' });
  await expect(dialog.getByLabel('Description')).toBeVisible();
  return dialog;
}
async function expense(page, description, bill) {
  const d = await editor(page);
  await d.getByLabel('Paid from').selectOption('1');
  await d.locator('[data-quick-amount]').fill('12.34');
  await d.getByLabel('Description').fill(description);
  await d.getByRole('combobox', { name: 'Payee', exact: true }).selectOption('name:Groceries and retail');
  if (bill !== undefined) await d.getByLabel(/Subscription \(optional\)/).selectOption(bill);
  return d;
}
async function search(page, description) {
  await page.getByRole('textbox', { name: 'Search transaction descriptions' }).fill(description);
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
}
async function save(d, name = 'Save transaction') {
  await d.getByRole('button', { name, exact: true }).click();
  await expect(d).toBeHidden();
}
const split = (s, desc) => s.transactions.flatMap(t => t.attributes.transactions).find(t => t.description === desc);

test.beforeEach(async ({ context, request }) => {
  // No browser navigation or network requests outside the owned apps.
  await context.route('**/*', route => [live, demo, secureOrigin].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  await control(request, 'reset');
});

test('connect rejects bad credentials; session is HttpOnly, strict and survives restart', async ({ page, context, request }) => {
  await connect(page, 'fictional-invalid-token');
  await expect(page.getByText(/Firefly III rejected the token/)).toBeVisible();
  await connect(page);
  const cookie = (await context.cookies(live)).find(c => c.name === 'ledgerly_session');
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe('Strict');
  expect(cookie?.value).not.toContain(process.env.E2E_TOKEN);
  expect(await page.evaluate(() => document.cookie)).not.toContain('ledgerly_session');
  const before = await state(request);
  await go(page, 'transactions', 'Transactions');
  await save(await expense(page, 'Restart expense'));
  await expect(page.getByRole('button', { name: 'Edit Restart expense' })).toBeVisible();
  const saved = await state(request);
  await control(request, 'restart');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Edit Restart expense' })).toBeVisible();
  const after = await state(request);
  expect(after.transactions).toEqual(saved.transactions);
  expect(after.accounts).toEqual(before.accounts); // fixed fixture balances, not real accounting evidence
  const cross = await request.post(`${live}/api/ff/v1/transactions`, { headers: { Origin: 'http://untrusted.invalid' }, data: {} });
  expect(cross.status()).toBe(403);
  const csp = (await request.get(`${live}/`)).headers()['content-security-policy'];
  expect(csp).toContain("'strict-dynamic'");
  expect(csp).not.toContain('unsafe-eval');
});

test('runtime proxy denies unreviewed routes without forwarding to Firefly', async ({ page, request }) => {
  await connect(page);
  // page.request shares the authenticated browser cookie. Every write also supplies the valid origin.
  const denied = [
    ['DELETE', 'accounts/1'], ['POST', 'recurrences/1/trigger'],
    ['POST', 'rule-groups/1/trigger'], ['POST', 'data/bulk/transactions'],
    ['DELETE', 'transactions'], ['PUT', 'preferences/convert_to_primary'],
    ['GET', 'preferences/unknown'], ['GET', 'exchange-rates/USD/PHP/2025-01-02'],
    ['GET', 'accounts/not-an-id'], ['GET', 'rules/validate-expression'],
    ['DELETE', 'tags/some-name'], ['PUT', 'budgets/1/limits/not-an-id'],
    ['GET', 'currencies/PHP'], ['PUT', 'currencies/php'],
    ['GET', 'configuration/convert_to_primary'], ['GET', 'configuration/not-an-id'],
  ];
  const before = await state(request);
  for (const [method, path] of denied) {
    const response = await page.request.fetch(`${live}/api/ff/v1/${path}`, {
      method, headers: { Origin: live }, maxRedirects: 0, failOnStatusCode: false,
    });
    expect(response.status(), `${method} ${path}`).toBe(404);
    expect(await response.json(), `${method} ${path}`).toEqual({ message: 'API operation is not exposed by Ledgerly.' });
  }
  // The upstream may return the same 404 status; the attempt log, not the status alone, proves denial.
  const attempted = (await state(request)).requests.slice(before.requests.length);
  for (const [method, path] of denied) {
    expect(attempted.filter(entry => entry.method === method && entry.path === `/api/v1/${path}`), `${method} ${path} reached upstream`).toEqual([]);
  }
  // Positive control uses a unique ID; upstream returns its own 404 and records the request.
  const positive = await page.request.get(`${live}/api/ff/v1/accounts/987654321`, { maxRedirects: 0 });
  expect(positive.status()).toBe(404);
  expect(await positive.json()).toEqual({ message: 'Unsupported fixture route' });
  const after = await state(request);
  expect(after.requests.filter(entry => entry.method === 'GET' && entry.path === '/api/v1/accounts/987654321')).toHaveLength(1);
  expect(after.accounts).toEqual(before.accounts);
  expect(after.writes).toEqual(before.writes);
});

test('proxy input validation rejects unsupported fields and queries before forwarding', async ({ page, request }) => {
  await connect(page);
  const invalid = [
    ['PUT','bills/987654321',{name:'Synthetic',currency_code:'USD'}],
    ['PUT','accounts/987654321',{name:'Synthetic',active:true,include_net_worth:true,opening_balance:'100.00'}],
    ['PUT','transactions/987654321',{apply_rules:false,fire_webhooks:false,transactions:[{transaction_journal_id:'1',type:'deposit'}]}],
    ['POST','rules/987654321/trigger?start=2025-02-01',undefined],
    ['POST','rules/987654321/trigger?start=2025-02-01&end=2025-02-28&end=2025-03-01',undefined],
    ['GET','rules/987654321/test?start=2025-02-30&end=2025-03-01',undefined],
    ['GET','accounts/987654321?_method=DELETE',undefined],
    ['DELETE','transactions/987654321',{unexpected:true}],
  ];
  const before=await state(request);
  for(const [method,path,data] of invalid){
    const r=await page.request.fetch(`${live}/api/ff/v1/${path}`,{method,headers:{Origin:live},...(data===undefined?{}:{data}),maxRedirects:0,failOnStatusCode:false});
    expect(r.status(),`${method} ${path}`).toBe(400);
    expect((await r.json()).message).toMatch(/^Invalid API (?:query parameters|request body)\.$/);
  }
  const rejected=await state(request);
  expect(rejected.requests.slice(before.requests.length).filter(r=>r.path.includes('987654321'))).toEqual([]);
  expect(rejected.writes).toEqual(before.writes);
  expect(rejected.transactions).toEqual(before.transactions);
  const demoRead=await request.get(`${demo}/api/ff/v1/accounts?limit=51`);
  expect(demoRead.status()).toBe(400);
  // Positive UI control: current legal transaction shape remains usable.
  await go(page,'transactions','Transactions');
  await save(await expense(page,'Proxy input positive control'));
  expect(split(await state(request),'Proxy input positive control').amount).toBe('12.34');
});

test('expense create, search, rejected edit rollback, successful edit and delete', async ({ page, request }) => {
  await connect(page);
  await go(page, 'transactions', 'Transactions');
  await save(await expense(page, 'Fixture groceries'));
  await save(await expense(page, 'Unrelated expense'));
  await search(page, 'Fixture groceries');
  await expect(page.getByRole('button', { name: 'Edit Fixture groceries' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit Unrelated expense' })).toHaveCount(0);
  const before = await state(request);
  const id = before.transactions.find(t => t.attributes.transactions.some(s => s.description === 'Fixture groceries')).id;
  await page.getByRole('button', { name: 'Edit Fixture groceries' }).click();
  const d = page.getByRole('dialog', { name: 'Edit transaction' });
  await d.getByLabel('Description').fill('Rejected expense');
  await control(request, 'fail', { method: 'PUT', path: `transactions/${id}` });
  await d.getByRole('button', { name: 'Save changes' }).click();
  await expect(d.getByText(/Check the entered values/).first()).toBeVisible();
  await expect(d.getByText('PRIVATE_FIXTURE_ERROR')).toHaveCount(0);
  await expect.poll(async () => (await state(request)).transactions).toEqual(before.transactions);
  await d.getByRole('button', { name: 'Close transaction editor' }).click();
  await expect(page.getByRole('button', { name: 'Edit Fixture groceries' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit Fixture groceries' }).click();
  await d.locator('[data-quick-amount]').fill('23.45');
  await save(d, 'Save changes');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Edit Fixture groceries' })).toBeVisible();
  expect(split(await state(request), 'Fixture groceries').amount).toBe('23.45');
  await page.getByRole('button', { name: 'Edit Fixture groceries' }).click();
  await d.getByRole('button', { name: 'Delete transaction', exact: true }).click();
  await d.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(split(await state(request), 'Fixture groceries')).toBeTruthy();
  await d.getByRole('button', { name: 'Delete transaction', exact: true }).click();
  await save(d, 'Confirm delete');
  await expect(page.getByRole('button', { name: 'Edit Fixture groceries' })).toHaveCount(0);
  expect(split(await state(request), 'Fixture groceries')).toBeUndefined();
  expect(split(await state(request), 'Unrelated expense')).toBeTruthy();
});

test('income and split expense remain supported', async ({ page, request }) => {
  await connect(page);
  await go(page, 'transactions', 'Transactions');
  let d = await editor(page);
  await d.getByRole('button', { name: 'Income', exact: true }).click();
  await d.getByLabel('Receiving account').selectOption('1');
  await d.getByRole('combobox', { name: 'Payer', exact: true }).selectOption('name:Employer');
  await d.locator('[data-quick-amount]').fill('50.25');
  await d.getByLabel('Description').fill('Fixture income');
  await save(d);
  d = await expense(page, 'First split');
  await d.getByRole('button', { name: 'Add split' }).click();
  await d.getByLabel('Split group title').fill('Fixture split group');
  await d.locator('input[name="splits.1.amount"]').fill('5.67');
  await d.locator('input[name="splits.1.description"]').fill('Second split');
  await save(d);
  const s = await state(request);
  expect(split(s, 'Fixture income')).toMatchObject({ type: 'deposit', amount: '50.25' });
  const group = s.transactions.find(t => t.attributes.group_title === 'Fixture split group');
  expect(group.attributes.transactions.map(t => t.amount)).toEqual(['12.34','5.67']);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Edit First split' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit Second split' })).toBeVisible();
});

test('read failure shows retry and recovers', async ({ page, request }) => {
  await connect(page);
  await go(page, 'transactions', 'Transactions');
  await expect(page.getByRole('heading', { name: 'Transactions', exact: true })).toBeVisible();
  await control(request, 'fail', { method: 'GET', path: 'budgets' });
  await go(page, 'budgets', 'Budgets');
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Groceries', exact: true })).toBeVisible();
});

test('USD/PHP and PHP/USD transfer amounts, same currency and validation', async ({ page, request }) => {
  await connect(page);
  await go(page, 'transactions', 'Transactions');
  for (const [from, to, sent, received, description] of [['1','90','10.25','600.75','USD to PHP'], ['90','1','600.75','10.25','PHP to USD'], ['1','2','5.50',null,'USD to USD']]) {
    const d = await editor(page);
    await d.getByRole('button', { name: 'Transfer', exact: true }).click();
    await d.getByLabel('From account').selectOption(from);
    await d.getByLabel('To account').selectOption(to);
    await d.locator('[data-quick-amount]').fill(sent);
    await d.getByLabel('Description').fill(description);
    if (received) {
      await d.getByRole('button', { name: 'Save transaction', exact: true }).click();
      await expect(d.locator('section span[role="alert"]').getByText('Enter the amount in the other currency.', { exact: true })).toBeVisible();
      await expect(d.locator('[data-editor-errors]').getByText('Enter the amount in the other currency.', { exact: true })).toBeVisible();
      await expect.poll(async () => split(await state(request), description)).toBeUndefined();
      await d.getByLabel(/Amount received/).fill(received);
    } else await expect(d.getByLabel(/Amount received/)).toHaveCount(0);
    await save(d);
    await page.reload();
    await page.getByRole('button', { name: `Edit ${description}` }).click();
    const edit = page.getByRole('dialog', { name: 'Edit transaction' });
    await expect(edit.locator('[data-quick-amount]')).toHaveValue(sent);
    if (received) await expect(edit.getByLabel(/Amount received/)).toHaveValue(received);
    const saved = split(await state(request), description);
    expect(saved.amount).toBe(sent);
    if (received) expect(saved.foreign_amount).toBe(received);
    if (description === 'USD to PHP') {
      await edit.getByLabel(/Amount received/).fill('601.25');
      await save(edit, 'Save changes');
      expect(split(await state(request), description).foreign_amount).toBe('601.25');
    } else await edit.getByRole('button', { name: 'Close transaction editor' }).click();
  }
});

test('enable PHP, change primary and custom definition lifecycle', async ({ page, request }) => {
  await control(request, 'reset', { phpDisabled: true });
  await connect(page);
  const before = await state(request);
  await go(page, 'settings', 'Settings');
  await page.getByLabel('Enable a currency').selectOption('PHP');
  await page.getByRole('button', { name: 'Enable', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Disable PHP' })).toBeVisible();
  await page.getByLabel('Change primary currency').selectOption('PHP');
  await page.getByRole('button', { name: 'Set primary' }).click();
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect.poll(async () => (await state(request)).currencies.find(c => c.attributes.primary).attributes.code).toBe('PHP');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Disable USD' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Disable PHP' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add custom currency' }).click();
  await page.getByLabel('Currency name').fill('Fixture credits');
  await page.getByLabel('Currency code').fill('XCR');
  await page.getByLabel('Currency symbol').fill('CR');
  await page.getByLabel('Decimal places').selectOption('3');
  await page.getByRole('button', { name: 'Create currency' }).click();
  await expect(page.getByRole('button', { name: 'Disable XCR' })).toBeVisible();
  await page.getByLabel('Manage currency definition').selectOption('XCR');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Currency code')).toBeDisabled();
  await expect(page.getByLabel('Decimal places')).toBeDisabled();
  await page.getByLabel('Currency name').fill('Renamed fixture credits');
  await page.getByLabel('Currency symbol').fill('FC');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect.poll(async () => (await state(request)).currencies.find(c => c.attributes.code === 'XCR').attributes.name).toBe('Renamed fixture credits');
  expect((await state(request)).currencies.find(c => c.attributes.code === 'XCR').attributes).toMatchObject({ decimal_places: 3, symbol: 'FC', primary: false });
  await page.getByRole('button', { name: 'Disable XCR' }).click();
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await page.getByLabel('Manage currency definition').selectOption('XCR');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Delete currency' })).toBeDisabled();
  await page.getByLabel('Type XCR to confirm').fill('XCR');
  await page.getByRole('button', { name: 'Delete currency' }).click();
  await expect.poll(async () => (await state(request)).currencies.some(c => c.attributes.code === 'XCR')).toBe(false);
  const after = await state(request);
  expect(after.accounts).toEqual(before.accounts);
  expect(after.transactions).toEqual(before.transactions);
  expect(after.currencies.find(c => c.attributes.primary).attributes.code).toBe('PHP');
});

test('dashboard native net worth and explicitly labeled fallback', async ({ page, request }) => {
  await connect(page);
  await expect(page.getByRole('heading', { name: 'Net worth by currency' })).toBeVisible();
  await expect(page.getByText('11,415.28', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('12,345.67', { exact: false }).first()).toBeVisible();
  await page.getByLabel('Chart and cash-flow currency').selectOption('PHP');
  await expect(page.getByText('11,415.28', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('12,345.67', { exact: false }).first()).toBeVisible();
  await control(request, 'conversion');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Account balances by currency' })).toBeVisible();
  await expect(page.getByText('Native account balances', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Net worth by currency' })).toHaveCount(0);
  await expect(page.getByText('Showing dated balances of currently active asset and liability accounts', {exact:false})).toBeVisible();
  await control(request, 'balance-unknown-scope');
  await page.reload();
  const fallback=page.locator('[data-slot=card]').filter({has:page.getByRole('heading',{name:'Account balances by currency'})});
  await expect(fallback.getByText('Some dated balances or account details are unavailable; the breakdown is incomplete.')).toBeVisible();
  await expect(fallback.getByText('12,345.67',{exact:false})).toHaveCount(0);
});

test('budget create, edit, cancellation and deletion preserve other records', async ({ page, request }) => {
  await connect(page);
  await go(page, 'budgets', 'Budgets');
  await expect(page.getByRole('heading', { name: 'Groceries', exact: true })).toBeVisible();
  const before = await state(request);
  await page.getByRole('button', { name: 'New budget', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill('Fixture budget');
  await save(dialog, 'Save');
  await page.getByRole('button', { name: 'Edit Fixture budget' }).click();
  await dialog.getByLabel('Name', { exact: true }).fill('Renamed budget');
  await save(dialog, 'Save');
  await page.reload();
  const card = page.locator('[data-slot=card]').filter({ has: page.getByRole('heading', { name: 'Renamed budget', exact: true }) });
  await card.getByRole('button', { name: 'Add period limit' }).click();
  await dialog.getByLabel('Limit amount').fill('100.25');
  await dialog.getByRole('combobox', { name: 'Currency', exact: true }).selectOption('USD');
  await save(dialog, 'Save');
  await card.getByRole('button', { name: 'Edit limit' }).click();
  await dialog.getByLabel('Limit amount').fill('200.25');
  await save(dialog, 'Save');
  await card.getByRole('button', { name: 'Delete limit' }).click();
  await save(dialog, 'Delete period limit');
  await page.getByRole('button', { name: 'Delete Renamed budget' }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { name: 'Renamed budget' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete Renamed budget' }).click();
  await save(dialog, 'Delete budget');
  await expect(page.getByRole('heading', { name: 'Renamed budget' })).toHaveCount(0);
  expect((await state(request)).budgets).toEqual(before.budgets);
});

test('subscription expense link, reassignment, unrelated edit and unlink without duplicate', async ({ page, request }) => {
  await connect(page);
  await go(page, 'transactions', 'Transactions');
  await save(await expense(page, 'Subscription fixture', '1'));
  let s = await state(request);
  expect(split(s, 'Subscription fixture').bill_id).toBe('1');
  await go(page, 'subscriptions', 'Subscriptions');
  await page.getByRole('button', { name: 'Linked transactions for Internet' }).click();
  await expect(page.getByRole('dialog').getByText('Subscription fixture', { exact: true })).toBeVisible();
  await go(page, 'transactions', 'Transactions');
  for (const choice of ['2', undefined, '']) {
    await page.reload();
    await page.getByRole('button', { name: 'Edit Subscription fixture' }).click();
    const d = page.getByRole('dialog', { name: 'Edit transaction' });
    if (choice !== undefined) await d.getByLabel(/Subscription \(optional\)/).selectOption(choice);
    else { await d.getByText('Tags and notes', { exact: false }).click(); await d.getByLabel('Notes', { exact: true }).fill('Unrelated note'); }
    await save(d, 'Save changes');
    s = await state(request);
    expect(s.transactions).toHaveLength(1);
    expect(split(s, 'Subscription fixture').bill_id).toBe(choice === '' ? null : '2');
    expect(split(s, 'Subscription fixture').amount).toBe('12.34');
  }
});

test('edit preservation: stale subscription edit never overwrites a newer note', async ({ page, request }) => {
  await connect(page);
  await go(page, 'subscriptions', 'Subscriptions');
  const original=(await state(request)).bills[0];
  await page.getByRole('button', { name: `Edit ${original.attributes.name}`, exact:true }).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByLabel('Subscription name').fill('Stale rename');
  await control(request,'bill-note',{id:original.id,notes:'Newer synthetic note'});
  await dialog.getByRole('button',{name:'Save subscription',exact:true}).click();
  await expect(dialog.getByText(/This record or its related information has changed/)).toBeVisible();
  const after=await state(request);
  expect(after.bills.find(b=>b.id===original.id).attributes).toEqual({...original.attributes,notes:'Newer synthetic note'});
  expect(after.requests.filter(r=>r.method==='PUT'&&r.path===`/api/v1/bills/${original.id}`)).toHaveLength(0);
});

test('subscription definition create, edit and delete', async ({ page, request }) => {
  await connect(page);
  await go(page, 'subscriptions', 'Subscriptions');
  const before = await state(request);
  await page.getByRole('button', { name: 'New subscription', exact: true }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Subscription name').fill('Fixture service');
  await d.getByRole('combobox', { name: 'Currency', exact: true }).selectOption('USD');
  await d.getByLabel('Minimum amount').fill('10.25');
  await d.getByLabel('Maximum amount').fill('12.50');
  await save(d, 'Save subscription');
  await page.getByRole('button', { name: 'Edit Fixture service' }).click();
  await d.getByLabel('Subscription name').fill('Renamed service');
  await save(d, 'Save subscription');
  await page.reload();
  await page.getByRole('button', { name: 'Delete Renamed service' }).click();
  await d.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Delete Renamed service' }).click();
  await save(d, 'Delete subscription');
  await expect(page.getByRole('heading', { name: 'Renamed service' })).toHaveCount(0);
  expect((await state(request)).bills).toEqual(before.bills);
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`demo read-only budgets, filter, themes and responsive ${viewport.width}px`, async ({ page, request }) => {
    await page.setViewportSize(viewport);
    await page.goto(`${demo}/budgets`);
    await expect(page.getByRole('heading', { name: 'Budgets', exact: true })).toBeVisible();
    await page.getByLabel('Budget month').fill('2026-11');
    await expect(page.getByRole('heading', { name: 'Groceries', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'New budget', exact: true })).toBeDisabled();
    for (const theme of ['light', 'dark']) {
      await page.getByLabel('Color theme').selectOption(theme);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.getByRole('heading', { name: 'Groceries', exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
    }
    await page.goto(`${demo}/transactions`);
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
    await page.getByLabel('From', { exact: true }).fill('2026-11-01');
    await page.getByLabel('To', { exact: true }).fill('2026-11-30');
    await search(page, 'Market groceries');
    await expect(page.getByText('Market groceries', { exact: true })).toBeVisible();
    const write = await request.post(`${demo}/api/ff/v1/transactions`, { headers: { Origin: demo }, data: {} });
    expect(write.status()).toBe(405);
  });
}

// Keep the native month input, but prevent clipping even for the longest English month.
// Uses read-only demo data and requires no disposable or personal Firefly credentials.
test.describe('budget month picker', () => {
  test.use({ locale: 'en-US' });
  for (const width of [320, 375, 390, 768, 1440]) {
    test(`fits and navigates at ${width}px in both themes`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: width >= 768 ? 900 : 844 });
      // The real clock is unnecessary for the month reset assertion.
      await page.clock.setFixedTime(new Date('2026-11-15T12:00:00Z'));
      await page.goto(`${demo}/budgets`);
      const month = page.getByLabel('Budget month', { exact: true });
      const reset = page.getByRole('button', { name: 'This month', exact: true });
      const card = page.locator('[data-slot="card"]').filter({ has: month });
      await expect(card).toHaveCount(1);
      await expect(month).toHaveValue('2026-11');
      for (const theme of ['light', 'dark']) {
        console.log(`[budgets] ${width}px ${theme}`);
        await page.getByLabel('Color theme').selectOption(theme);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await month.fill('2026-09');
        await expect(month).toHaveValue('2026-09');
        const label = card.getByRole('heading', { name: 'September 2026', exact: true });
        await expect(label).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Groceries', exact: true })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        // Bounding boxes alone cannot inspect the browser's native month text. Reserve
        // space for its date segments and calendar icon, in addition to measuring text.
        const geometry = await month.evaluate(el => {
          const style = getComputedStyle(el);
          const ctx = document.createElement('canvas').getContext('2d');
          ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const textWidth = ctx.measureText('September 2026').width;
          const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
          const border = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
          const rect = el.getBoundingClientRect();
          const parent = el.parentElement.getBoundingClientRect();
          return { width: rect.width, required: textWidth + padding + border + 36,
            parentWidth: parent.width, left: rect.left, right: rect.right, viewport: innerWidth };
        });
        expect(geometry.width, 'Room for full month, year and native calendar affordance').toBeGreaterThanOrEqual(geometry.required);
        expect(geometry.left).toBeGreaterThanOrEqual(0);
        expect(geometry.right).toBeLessThanOrEqual(geometry.viewport + 1);
        const inputBox = await month.boundingBox(), buttonBox = await reset.boundingBox();
        expect(inputBox.height).toBeGreaterThanOrEqual(44);
        expect(buttonBox.height).toBeGreaterThanOrEqual(44);
        if (width < 640) {
          expect(Math.abs(geometry.width - geometry.parentWidth)).toBeLessThanOrEqual(1);
          expect(buttonBox.y).toBeGreaterThanOrEqual(inputBox.y + inputBox.height);
          expect(Math.abs(buttonBox.width - inputBox.width)).toBeLessThanOrEqual(1);
        } else {
          expect(Math.abs(buttonBox.y - inputBox.y)).toBeLessThanOrEqual(1);
          expect(buttonBox.x).toBeGreaterThanOrEqual(inputBox.x + inputBox.width);
        }
        expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
        expect(await label.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
        await info.attach(`budget-month-${width}-${theme}`, { body: await card.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
        await card.getByRole('button', { name: 'Previous month', exact: true }).click();
        await expect(month).toHaveValue('2026-08');
        await card.getByRole('button', { name: 'Next month', exact: true }).click();
        await expect(month).toHaveValue('2026-09');
        await reset.click();
        await expect(month).toHaveValue('2026-11');
        await expect(card.getByRole('heading', { name: 'November 2026', exact: true })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Groceries', exact: true })).toBeVisible();
      }
    });
  }
});

// P1: dates are calendar selections; a widened account read must not widen display.
test('date boundaries: account activity retains only selected-day splits', async ({ page, request }) => {
  await connect(page);
  const entries = [
    ['Previous-day activity','2025-12-30T23:59:59-05:00'],
    ['Selected-day early activity','2025-12-31T00:00:00+08:00'],
    ['Selected-day late activity','2025-12-31T23:59:59-05:00'],
    ['Following-day activity','2026-01-01T00:00:00+08:00'],
  ];
  // Seed only the owned synthetic HTTP fixture. Intentionally mix split dates to exercise local filtering.
  const seeded = await request.post(`${fixture}/api/v1/transactions`, {
    headers: { Authorization: `Bearer ${process.env.E2E_TOKEN}` },
    data: { group_title: 'Date boundaries', transactions: entries.map(([description,date])=>({type:'withdrawal',description,date,amount:'12.34',currency_code:'USD',source_id:'1',destination_name:'Groceries and retail'})) },
  });
  expect(seeded.ok()).toBeTruthy();
  const before = await state(request);
  await page.goto(`${live}/accounts/1`);
  await page.getByLabel('From date', { exact:true }).fill('2025-12-31');
  await page.getByLabel('To date', { exact:true }).fill('2025-12-31');
  const read = page.waitForRequest(r=>{
    const u=new URL(r.url());return r.method()==='GET'&&u.pathname==='/api/ff/v1/accounts/1/transactions'&&u.searchParams.get('start')==='2025-12-31';
  });
  await page.getByRole('button',{name:'Apply period'}).click();
  expect(new URL((await read).url()).searchParams.get('end')).toBe('2026-01-01');
  await expect(page.getByText('Selected-day early activity',{exact:true})).toBeVisible();
  await expect(page.getByText('Selected-day late activity',{exact:true})).toBeVisible();
  await expect(page.getByText('Previous-day activity',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Following-day activity',{exact:true})).toHaveCount(0);
  expect((await state(request)).writes).toEqual(before.writes);
});

test('date boundaries: one-day report keeps exact aggregate request bounds', async ({ page, request }) => {
  await connect(page);
  await go(page,'reports','Reports');
  const before = await state(request);
  await page.getByRole('button',{name:'Income vs. expense',exact:true}).click();
  await page.getByRole('combobox',{name:'Date range',exact:true}).selectOption('Custom');
  await page.getByLabel('Start date',{exact:true}).fill('2025-12-31');
  await page.getByLabel('End date',{exact:true}).fill('2025-12-31');
  const paths=['/api/ff/v1/insight/income/total','/api/ff/v1/insight/expense/total'];
  const reads=paths.map(path=>page.waitForRequest(r=>{const u=new URL(r.url());return r.method()==='GET'&&u.pathname===path&&u.searchParams.get('start')==='2025-12-31';}));
  await page.getByRole('button',{name:'Apply range'}).click();
  for(const read of await Promise.all(reads)) expect(new URL(read.url()).searchParams.get('end')).toBe('2025-12-31');
  await expect(page.getByText('No report data for this period and currency. Try changing the filters.')).toBeVisible();
  expect((await state(request)).writes).toEqual(before.writes);
});

async function paginatedBudgetReport(page, repeatSecondPage=false) {
  const reads=[];
  await page.route('**/api/ff/v1/budgets?**', async route=>{
    const requested=Number(new URL(route.request().url()).searchParams.get('page')??1);
    reads.push(requested);
    const n=repeatSecondPage?1:requested;
    await route.fulfill({json:{data:[{type:'budgets',id:String(9000+n),attributes:{name:`Pagination budget ${n}`,active:true}}],meta:{pagination:{total:2,count:1,per_page:1,current_page:n,total_pages:2}}}});
  });
  await page.route('**/api/ff/v1/budgets/*/limits?**',async route=>{
    const u=new URL(route.request().url()),id=u.pathname.split('/').at(-2);
    if(!['9001','9002'].includes(id))return route.continue();
    await route.fulfill({json:{data:[{type:'budget_limits',id:id,budget_id:id,attributes:{budget_id:id,start:u.searchParams.get('start'),end:u.searchParams.get('end'),currency_code:'USD',currency_symbol:'$',currency_decimal_places:2,amount:'100.00',spent:[]}}],meta:{pagination:{total:1,count:1,per_page:50,current_page:1,total_pages:1}}}});
  });
  await page.getByRole('button',{name:'Budget performance',exact:true}).click();
  return reads;
}

test('pagination completeness: report includes second page before enabling CSV export',async({page,request})=>{
  await connect(page);
  await go(page,'reports','Reports');
  const before=await state(request);
  const reads=await paginatedBudgetReport(page);
  const table=page.getByRole('region',{name:'Report data table'});
  await expect(table.getByText('Pagination budget 1',{exact:true})).toBeVisible();
  await expect(table.getByText('Pagination budget 2',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Export CSV',exact:true})).toBeEnabled();
  expect(reads).toContain(2);
  expect((await state(request)).writes).toEqual(before.writes);
});

test('pagination completeness: repeated page blocks report and CSV export',async({page,request})=>{
  await connect(page);
  await go(page,'reports','Reports');
  const before=await state(request);
  const reads=await paginatedBudgetReport(page,true);
  await expect(page.getByText('Could not load the complete list. Refresh or narrow the selection before continuing.',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Export CSV',exact:true})).toBeDisabled();
  await expect(page.getByRole('region',{name:'Report data table'})).toHaveCount(0);
  expect(reads).toContain(2);
  expect((await state(request)).writes).toEqual(before.writes);
});


for (const viewport of [{width:390,height:844},{width:1440,height:900}]) {
  test(`functional UI: optional field errors are revealed at ${viewport.width}px`, async ({page,request})=>{
    await page.setViewportSize(viewport);
    await connect(page);
    const d=await expense(page,'Disclosure regression');
    const optional=d.locator('details').filter({hasText:'Tags and notes'});
    await expect(optional).toHaveJSProperty('open',false);
    await optional.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(optional).toHaveJSProperty('open',true);
    await d.getByLabel('Notes',{exact:true}).fill('Preserve this note');
    await optional.locator('summary').click();
    await expect(optional).toHaveJSProperty('open',false);
    const before=await state(request);
    for(let attempt=0;attempt<2;attempt++){
      await control(request,'fail',{method:'POST',path:'transactions',field:'transactions.0.notes'});
      await d.getByRole('button',{name:'Save transaction',exact:true}).click();
      await expect(optional).toHaveJSProperty('open',true);
      await expect(d.locator('[data-editor-errors]')).toBeFocused();
      await expect(optional.locator('textarea')).toHaveValue('Preserve this note');
      await expect(optional.locator('textarea')).toHaveAttribute('aria-invalid','true');
      await expect(d.getByText('PRIVATE_FIXTURE_ERROR')).toHaveCount(0);
      await expect.poll(async()=>(await state(request)).transactions).toEqual(before.transactions);
      await optional.locator('summary').click();
      await expect(optional).toHaveJSProperty('open',false);
    }
    await save(d);
    expect(split(await state(request),'Disclosure regression').notes).toBe('Preserve this note');
  });
}


test('transaction status: protected groups show labels and reject stale bulk deletion',async({page,request})=>{
  await connect(page);
  await control(request,'transaction-status',{});
  await go(page,'transactions','Transactions');
  await page.getByRole('button',{name:'Clear all',exact:true}).click();
  // Split descriptions include a visible Split label inside the same paragraph.
  await expect(page.locator('p').filter({hasText:/^Already reconciled\s*Split$/})).toBeVisible();
  await expect(page.locator('p').filter({hasText:/^Protected sibling\s*Split$/})).toBeVisible();
  for(const name of ['Initial account entry','Correction entry','Credit entry','Debit entry'])await expect(page.getByText(name,{exact:true})).toBeVisible();
  await expect(page.getByText('Reconciled',{exact:true})).toBeVisible();
  for(const label of ['Opening balance','Reconciliation','Liability credit','Liability debit'])await expect(page.getByText(label,{exact:true})).toBeVisible();
  for(const name of ['Already reconciled','Protected sibling','Initial account entry','Correction entry','Credit entry','Debit entry']){
    await expect(page.getByRole('checkbox',{name:`Select group: ${name}`,exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:`Edit ${name}`,exact:true})).toHaveCount(0);
  }
  await expect(page.getByRole('button',{name:'Edit Ordinary entry',exact:true})).toBeVisible();
  await page.getByRole('checkbox',{name:'Select displayed transaction groups',exact:true}).check();
  await expect(page.getByText(/1 selected/)).toBeVisible();
  await page.getByRole('button',{name:'Delete',exact:true}).click();
  await expect(page.getByRole('button',{name:'Confirm deletion',exact:true})).toBeEnabled();
  await control(request,'transaction-status',{reconcileId:'9006'});
  const before=await state(request);
  await page.getByRole('button',{name:'Confirm deletion',exact:true}).click();
  await expect(page.getByText(/Ordinary entry \(group 9006\): Reconciled transaction groups are read-only here/)).toBeVisible();
  const after=await state(request);
  expect(after.writes).toEqual(before.writes);
  const attempts=after.requests.slice(before.requests.length);
  expect(attempts.some(r=>r.method==='GET'&&r.path==='/api/v1/transactions/9006')).toBe(true);
  expect(attempts.filter(r=>r.method==='DELETE'||r.method==='PUT')).toEqual([]);
  expect(after.transactions).toEqual(before.transactions);
});

test('transaction references: create, reopen, preserve, edit and clear metadata',async({page,request})=>{
 await connect(page);await go(page,'transactions','Transactions');
 let d=await expense(page,'Reference test expense');
 await d.locator('summary').filter({hasText:/^References$/}).click();
 await d.getByLabel('Internal reference',{exact:true}).fill('REF-100');
 await d.getByLabel('External ID',{exact:true}).fill('EXT-100');
 await d.getByLabel('External URL',{exact:true}).fill('https://example.invalid/receipt');
 await d.locator('summary').filter({hasText:/^Additional dates$/}).click();
 await d.getByLabel('Invoice date',{exact:true}).fill('2025-02-03');
 await d.getByLabel('Payment date',{exact:true}).fill('2025-02-04');
 await save(d);await search(page,'Reference test expense');
 const stored=split(await state(request),'Reference test expense');
 expect(stored).toMatchObject({internal_reference:'REF-100',external_id:'EXT-100',external_url:'https://example.invalid/receipt',amount:'12.34'});
 expect(stored.invoice_date.slice(0,10)).toBe('2025-02-03');
 expect(stored.payment_date.slice(0,10)).toBe('2025-02-04');
 const open=async()=>{await page.getByRole('button',{name:'Edit Reference test expense',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Edit transaction'});await expect(dialog.getByLabel('Description')).toBeVisible();return dialog;};
 d=await open();await d.locator('[data-quick-amount]').fill('23.45');await save(d,'Save changes');
 const preserved=split(await state(request),'Reference test expense');
 expect(preserved).toMatchObject({amount:'23.45',internal_reference:stored.internal_reference,external_id:stored.external_id,external_url:stored.external_url,invoice_date:stored.invoice_date,payment_date:stored.payment_date});
 d=await open();await d.locator('summary').filter({hasText:/^References$/}).click();
 await expect(d.getByLabel('Internal reference',{exact:true})).toHaveValue('REF-100');
 await d.getByLabel('External URL',{exact:true}).fill('javascript:alert(1)');
 const before=await state(request);await d.getByRole('button',{name:'Save changes',exact:true}).click();
 await expect(d.getByText('Enter an absolute HTTP or HTTPS URL without credentials.').first()).toBeVisible();
 expect((await state(request)).writes).toEqual(before.writes);
 await d.locator('input[name="splits.0.external_url"]').fill('');await d.getByLabel('Internal reference',{exact:true}).fill('REF-200');
 await d.locator('summary').filter({hasText:/^Additional dates$/}).click();
 await expect(d.getByLabel('Invoice date',{exact:true})).toHaveValue('2025-02-03');
 await d.getByLabel('Invoice date',{exact:true}).fill('');await save(d,'Save changes');
 expect(split(await state(request),'Reference test expense')).toMatchObject({amount:'23.45',internal_reference:'REF-200',external_id:'EXT-100',external_url:null,invoice_date:null,payment_date:stored.payment_date});
});

test('foreign amounts: create, preserve, edit and prevent removal',async({page,request})=>{
 await connect(page);await go(page,'transactions','Transactions');
 let d=await expense(page,'Foreign expense regression');
 await d.locator('summary').filter({hasText:/^Foreign currency \(optional\)$/}).click();
 await d.getByRole('combobox',{name:'Original currency',exact:true}).selectOption('PHP');
 await d.getByLabel('Original amount (PHP)',{exact:true}).fill('690.25');
 await save(d);await search(page,'Foreign expense regression');
 expect(split(await state(request),'Foreign expense regression')).toMatchObject({amount:'12.34',currency_code:'USD',foreign_amount:'690.25',foreign_currency_code:'PHP'});
 await expect(page.getByText('Original · PHP',{exact:true})).toBeVisible();
 const open=async()=>{await page.getByRole('button',{name:'Edit Foreign expense regression',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Edit transaction'});await expect(dialog.getByLabel('Description')).toBeVisible();return dialog;};
 d=await open();await d.locator('[data-quick-amount]').fill('13.34');await save(d,'Save changes');
 expect(split(await state(request),'Foreign expense regression')).toMatchObject({amount:'13.34',foreign_amount:'690.25'});
 d=await open();await d.locator('summary').filter({hasText:/^Foreign currency · PHP$/}).click();
 await expect(d.getByRole('combobox',{name:'Original currency',exact:true})).toBeDisabled();
 await d.getByLabel('Original amount (PHP)',{exact:true}).fill('700.00');await save(d,'Save changes');
 expect(split(await state(request),'Foreign expense regression')).toMatchObject({amount:'13.34',foreign_amount:'700.00',foreign_currency_code:'PHP'});
 d=await editor(page);await d.getByRole('button',{name:'Income',exact:true}).click();
 await d.getByLabel('Receiving account').selectOption('90');await d.getByRole('combobox',{name:'Payer',exact:true}).selectOption('name:Employer');
 await d.locator('[data-quick-amount]').fill('112.00');await d.getByLabel('Description').fill('Foreign income regression');
 await d.locator('summary').filter({hasText:/^Foreign currency \(optional\)$/}).click();await d.getByRole('combobox',{name:'Original currency',exact:true}).selectOption('USD');await d.getByLabel('Original amount (USD)',{exact:true}).fill('2.00');await save(d);
 expect(split(await state(request),'Foreign income regression')).toMatchObject({type:'deposit',amount:'112.00',currency_code:'PHP',foreign_amount:'2.00',foreign_currency_code:'USD'});
});

test('transaction links: create and remove a directional journal relationship without changing transactions',async({page,request})=>{
  await connect(page);await go(page,'transactions','Transactions');
  await save(await expense(page,'Link source expense'));
  await save(await expense(page,'Link target expense'));
  const before=await state(request);
  const inward=split(before,'Link source expense').transaction_journal_id,outward=split(before,'Link target expense').transaction_journal_id;
  await page.getByRole('button',{name:'Manage links for Link source expense',exact:true}).click();
  const d=page.getByRole('dialog',{name:'Transaction links',exact:true});
  await expect(d.getByText('No links for this entry.',{exact:true})).toBeVisible();
  await d.getByRole('combobox',{name:'Linked entry',exact:true}).selectOption(outward);
  await d.getByRole('combobox',{name:'Relationship type',exact:true}).selectOption('3');
  await d.getByRole('combobox',{name:'Relationship direction',exact:true}).selectOption('inward');
  await d.getByRole('textbox',{name:'Link notes (optional)',exact:true}).fill('Synthetic relationship');
  await d.getByRole('button',{name:'Create link',exact:true}).click();
  await expect(d.getByText('Transaction linked.',{exact:true})).toBeVisible();
  const linked=await state(request);expect(linked['transaction-links']).toHaveLength(1);expect(linked['transaction-links'][0].attributes).toMatchObject({inward_id:inward,outward_id:outward,link_type_id:'3',notes:'Synthetic relationship'});
  expect(linked.transactions).toEqual(before.transactions);
  await d.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'Manage links for Link target expense',exact:true}).click();
  await expect(d.getByRole('region',{name:'Existing links'}).getByText('(partially) pays for',{exact:true})).toBeVisible();
  await d.getByRole('button',{name:'Remove link',exact:true}).click();
  await d.getByRole('button',{name:'Confirm removal',exact:true}).click();
  await expect(d.getByText('Link removed.',{exact:true})).toBeVisible();
  const after=await state(request);expect(after['transaction-links']).toEqual([]);expect(after.transactions).toEqual(before.transactions);expect(after.accounts).toEqual(before.accounts);
});

test('goal linking: create verified allocation and protect linked transfer from bulk deletion',async({page,request})=>{
 await connect(page);await go(page,'transactions','Transactions');
 const d=await editor(page);await d.getByRole('button',{name:'Transfer',exact:true}).click();
 await d.getByLabel('From account').selectOption('1');await d.getByLabel('To account').selectOption('2');
 await d.locator('[data-quick-amount]').fill('12.34');await d.getByLabel('Description').fill('Goal transfer regression');
 await d.getByRole('combobox',{name:'Savings goal',exact:true}).selectOption('1');await save(d);
 const saved=await state(request),g=saved.transactions.find(t=>t.attributes.transactions.some(s=>s.description==='Goal transfer regression'));
 expect(saved['piggy-banks'][0].attributes.current_amount).toBe('1512.34');expect(saved.goalEvents).toHaveLength(1);
 expect(saved.writes.find(w=>w.method==='POST'&&w.path==='transactions')?.body).toMatchObject({apply_rules:false,fire_webhooks:false,transactions:[{piggy_bank_id:1,amount:'12.34'}]});
 await page.getByRole('button',{name:'Edit Goal transfer regression',exact:true}).click();
 const edit=page.getByRole('dialog',{name:'Edit transaction',exact:true});await expect(edit.getByText('Goal-linked transfers are read-only here. Review the allocation in Firefly III.',{exact:true})).toBeVisible();
 await expect(edit.getByText('12.34 USD',{exact:true})).toBeVisible();await expect(edit.getByRole('button',{name:'Save transaction',exact:true})).toHaveCount(0);
 await edit.getByRole('button',{name:'Close transaction editor',exact:true}).click();
 await page.getByRole('checkbox',{name:'Select group: Goal transfer regression',exact:true}).check();
 await page.getByRole('button',{name:'Delete',exact:true}).click();
 await expect(page.getByRole('button',{name:'Confirm deletion',exact:true})).toBeDisabled();
 await expect(page.getByRole('region',{name:'Bulk operation preview'}).getByText(/Goal-linked transfers are read-only here/)).toBeVisible();
 const after=await state(request);expect(after.requests.filter(x=>x.method==='DELETE'&&x.path===`/api/v1/transactions/${g.id}`)).toHaveLength(0);expect(after.transactions).toEqual(saved.transactions);expect(after.goalEvents).toEqual(saved.goalEvents);
});

test('advanced search and cloning: saved filters, partial split search and new draft',async({page,request})=>{
  await connect(page);await go(page,'transactions','Transactions');
  let d=await expense(page,'Clone source visible');
  await d.locator('summary').filter({hasText:/^References$/}).click();
  await d.locator('input[name="splits.0.external_id"]').fill('CLONE-EXTERNAL');
  await d.getByRole('button',{name:'Add split',exact:true}).click();
  await d.getByLabel('Split group title').fill('Clone split group');
  await d.locator('input[name="splits.1.amount"]').fill('5.67');
  await d.locator('input[name="splits.1.description"]').fill('Hidden clone sibling');
  await save(d);
  const before=await state(request);
  const source=before.transactions.find(t=>t.attributes.group_title==='Clone split group');
  expect(source.attributes.transactions).toHaveLength(2);
  await page.getByRole('button',{name:'Filters',exact:true}).click();
  await page.getByRole('textbox',{name:'Search transaction descriptions'}).fill('Clone source visible');
  await page.getByRole('textbox',{name:'External ID equals',exact:true}).fill('CLONE-EXTERNAL');
  await page.getByRole('button',{name:'Apply',exact:true}).click();
  await expect(page.getByRole('button',{name:'Clone Clone source visible',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Clone Hidden clone sibling',exact:true})).toHaveCount(0);
  await page.getByRole('textbox',{name:'Filter name',exact:true}).fill('Clone source filter');
  await page.getByRole('button',{name:'Save filter',exact:true}).click();
  await page.reload();
  await page.getByRole('button',{name:'Filters',exact:true}).click();
  await page.getByRole('combobox',{name:'Saved filter',exact:true}).selectOption('Clone source filter');
  await page.getByRole('button',{name:'Load filter',exact:true}).click();
  await expect(page.getByRole('textbox',{name:'External ID equals',exact:true})).toHaveValue('CLONE-EXTERNAL');
  await page.getByRole('button',{name:'Clone Clone source visible',exact:true}).click();
  d=page.getByRole('dialog',{name:'Clone transaction',exact:true});
  await expect(d.locator('input[name="splits.1.description"]')).toHaveValue('Hidden clone sibling');
  await expect(d.locator('input[name="splits.1.amount"]')).toHaveValue('5.67');
  const draftState=await state(request);
  expect(draftState.writes).toEqual(before.writes);
  expect(draftState.requests.slice(before.requests.length).some(r=>r.method==='GET'&&r.path===`/api/v1/transactions/${source.id}`)).toBe(true);
  await d.locator('input[name="splits.0.description"]').fill('Cloned first entry');
  await d.locator('input[name="splits.1.description"]').fill('Cloned sibling');
  await d.getByLabel('Split group title').fill('New clone group');
  await save(d);
  const after=await state(request);
  expect(after.transactions.find(t=>t.id===source.id)).toEqual(source);
  const newGroup=after.transactions.find(t=>t.attributes.group_title==='New clone group');
  expect(newGroup.id).not.toBe(source.id);
  expect(newGroup.attributes.transactions.map(s=>s.amount)).toEqual(['12.34','5.67']);
  expect(newGroup.attributes.transactions.every(s=>!s.external_id&&!s.bill_id&&!s.reconciled&&!source.attributes.transactions.some(o=>o.transaction_journal_id===s.transaction_journal_id))).toBe(true);
  const write=after.writes.at(-1);
  expect(write).toMatchObject({method:'POST',path:'transactions',body:{error_if_duplicate_hash:true,apply_rules:false,fire_webhooks:false}});
  expect(write.body.transactions.every(s=>!s.transaction_journal_id&&!s.piggy_bank_id)).toBe(true);
  await page.getByRole('button',{name:'Remove filter',exact:true}).click();
  await expect(page.getByRole('combobox',{name:'Saved filter',exact:true})).toHaveValue('');
});

test('bulk preview: hidden siblings, cancel, confirm and expense reassignment',async({page,request})=>{
  await connect(page);await go(page,'transactions','Transactions');
  const d=await expense(page,'Bulk visible entry');
  await d.getByRole('button',{name:'Add split',exact:true}).click();
  await d.getByLabel('Split group title').fill('Bulk example group');
  await d.locator('input[name="splits.1.amount"]').fill('5.67');
  await d.locator('input[name="splits.1.description"]').fill('Hidden bulk sibling');
  await save(d);
  const before=await state(request),group=before.transactions.find(t=>t.attributes.group_title==='Bulk example group');
  expect(group.attributes.transactions).toHaveLength(2);
  await search(page,'Bulk visible entry');
  await page.getByRole('checkbox',{name:'Select group: Bulk visible entry',exact:true}).check();
  await expect(page.getByRole('checkbox',{name:'Select group: Hidden bulk sibling',exact:true})).toHaveCount(0);
  await page.getByPlaceholder('Tag name',{exact:true}).fill('bulk-reviewed');
  await page.getByRole('button',{name:'Tag',exact:true}).click();
  const preview=page.getByRole('region',{name:'Bulk operation preview',exact:true});
  await expect(preview.getByText(/Hidden bulk sibling/)).toBeVisible();
  expect((await state(request)).writes).toEqual(before.writes);
  await preview.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(preview).toHaveCount(0);
  expect((await state(request)).writes).toEqual(before.writes);
  await page.getByRole('button',{name:'Tag',exact:true}).click();
  await preview.getByRole('button',{name:'Confirm changes',exact:true}).click();
  const results=page.getByRole('region',{name:'Bulk operation results',exact:true});
  await expect(results.getByText('1 confirmed · 0 failed or unconfirmed',{exact:true})).toBeVisible();
  const tagged=await state(request);
  expect(tagged.transactions.find(t=>t.id===group.id).attributes.transactions.every(s=>s.tags.includes('bulk-reviewed'))).toBe(true);
  await page.getByRole('checkbox',{name:'Select group: Bulk visible entry',exact:true}).check();
  await page.getByRole('combobox',{name:/Replace expense counterparty/}).selectOption('5');
  await page.getByRole('button',{name:'Reassign expenses',exact:true}).click();
  await expect(preview.getByText(/Reassign to: Service providers/)).toBeVisible();
  await expect(preview.getByText(/Hidden bulk sibling/)).toBeVisible();
  expect((await state(request)).writes).toEqual(tagged.writes);
  await preview.getByRole('button',{name:'Confirm changes',exact:true}).click();
  await expect(results.getByText('1 confirmed · 0 failed or unconfirmed',{exact:true})).toBeVisible();
  const after=await state(request),updated=after.transactions.find(t=>t.id===group.id);
  expect(updated.attributes.transactions.map(s=>s.transaction_journal_id)).toEqual(group.attributes.transactions.map(s=>s.transaction_journal_id));
  expect(updated.attributes.transactions.map(s=>s.amount)).toEqual(group.attributes.transactions.map(s=>s.amount));
  expect(updated.attributes.transactions.every(s=>s.destination_id==='5'&&s.tags.includes('bulk-reviewed'))).toBe(true);
  expect(after.transactions.filter(t=>t.id!==group.id)).toEqual(before.transactions.filter(t=>t.id!==group.id));
  expect(after.writes.filter(w=>w.path==='data/bulk/transactions')).toHaveLength(0);
});

// PR.2 synthetic contract: deliberate cash choice is distinct from incomplete new names.
test('cash peer selection, native fallback, editing and cloning', async ({page,request})=>{
  await connect(page);await go(page,'transactions','Transactions');
  let d=await expense(page,'Cash contribution expense');
  const payee=d.getByRole('combobox',{name:'Payee',exact:true});
  await payee.selectOption('new');
  await d.getByRole('button',{name:'Save transaction',exact:true}).click();
  await expect(d.locator('[data-editor-errors]').getByText('Choose or enter the other account.')).toBeVisible();
  expect((await state(request)).writes).toHaveLength(0);
  // The inline validation error is part of the wrapped label's accessible name.
  const payeeWithError=d.getByRole('combobox',{name:/^Payee\b/});
  await expect(payeeWithError).toHaveValue('new');
  await payeeWithError.selectOption('cash');await save(d);
  let s=await state(request);const created=split(s,'Cash contribution expense');
  expect(created.destination_type).toBe('Cash account');
  expect(s.writes.at(-1).body.transactions[0].destination_name).toBe('');
  const cashId=created.destination_id;
  await expect(page.getByRole('button',{name:'Edit Cash contribution expense',exact:true})).toBeVisible();
  await expect(page.locator('.ledgerly-ledger-row').filter({has:page.getByRole('button',{name:'Edit Cash contribution expense',exact:true})}).getByText(/→ \(cash\)$/)).toBeVisible();
  await page.getByRole('button',{name:'Edit Cash contribution expense',exact:true}).click();
  d=page.getByRole('dialog',{name:'Edit transaction',exact:true});
  await expect(d.getByRole('combobox',{name:'Payee',exact:true})).toHaveValue('cash');
  await expect(d.getByLabel('Paid from').locator(`option[value="${cashId}"]`)).toHaveCount(0);
  await d.getByLabel('Description').fill('Cash contribution edited');await save(d,'Save changes');
  s=await state(request);expect(split(s,'Cash contribution edited').destination_id).toBe(cashId);
  expect(s.writes.at(-1).body.transactions[0]).not.toHaveProperty('destination_name');
  await page.getByRole('button',{name:'Clone Cash contribution edited',exact:true}).click();
  d=page.getByRole('dialog',{name:'Clone transaction',exact:true});
  await expect(d.getByRole('combobox',{name:'Payee',exact:true})).toHaveValue('cash');
  await d.getByLabel('Description').fill('Cash contribution clone');await save(d);
  expect(split(await state(request),'Cash contribution clone').destination_id).toBe(cashId);
  d=await editor(page);await d.getByRole('button',{name:'Income',exact:true}).click();
  await d.getByLabel('Receiving account').selectOption('1');await d.getByRole('combobox',{name:'Payer',exact:true}).selectOption('cash');
  await d.locator('[data-quick-amount]').fill('20.00');await d.getByLabel('Description').fill('Cash contribution income');await save(d);
  expect(split(await state(request),'Cash contribution income').source_id).toBe(cashId);
});

// Opt-in TLS fixture; no personal backend, no financial writes.
test('mixed origins preserve secure session cookies and reject cross-origin writes', async ({ page, context, request }) => {
  test.skip(!secureOrigin, 'Requires isolated test TLS relay');
  await connect(page);
  const local = (await context.cookies(live)).find(c => c.name === 'ledgerly_session');
  expect(local).toMatchObject({ httpOnly: true, secure: false, sameSite: 'Strict', path: '/' });
  await page.goto(secureOrigin);
  await expect(page.getByLabel('Personal Access Token')).toBeVisible();
  await page.getByLabel('Firefly III URL').fill(fixture);
  await page.getByLabel('Personal Access Token').fill('fictional-invalid-token');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText(/Firefly III rejected the token/)).toBeVisible();
  expect(new URL(page.url()).origin).toBe(secureOrigin);
  await page.getByLabel('Personal Access Token').fill(process.env.E2E_TOKEN);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page).toHaveURL(`${secureOrigin}/dashboard`);
  const secure = (await context.cookies(secureOrigin)).find(c => c.name === '__Host-ledgerly_session');
  expect(secure).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Strict', path: '/', domain: '127.0.0.1' });
  expect(secure.value).not.toContain(process.env.E2E_TOKEN);
  expect(await page.evaluate(() => document.cookie)).not.toContain('ledgerly_session');
  const before = await state(request);
  for (const [target, other] of [[secureOrigin, live], [live, secureOrigin]]) {
    for (const path of ['/api/session/connect', '/api/session/disconnect', '/api/ff/v1/transactions', '/api/reconciliation/batch', '/api/reconciliation/flag']) {
      const r = await page.request.post(target + path, { headers: { Origin: other }, data: {}, maxRedirects: 0 });
      expect(r.status(), `${target} ${path}`).toBe(403);
      expect(r.headers()['set-cookie']).toBeUndefined();
    }
  }
  expect((await state(request)).writes).toEqual(before.writes);
  const spoof = await request.post(live + '/api/session/disconnect', { headers: { Origin: secureOrigin, 'X-Forwarded-Host': new URL(secureOrigin).host, 'X-Forwarded-Proto': 'https' }, maxRedirects: 0 });
  expect(spoof.status()).toBe(403);
  const read = await page.request.get(secureOrigin + '/api/ff/v1/accounts?limit=1', { maxRedirects: 0 });
  expect(read.ok()).toBe(true);
  const logout = await page.request.post(secureOrigin + '/api/session/disconnect', { headers: { Origin: secureOrigin }, maxRedirects: 0 });
  expect(logout.status()).toBe(303);
  expect(logout.headers().location).toBe(secureOrigin + '/');
  expect(logout.headers()['set-cookie']).toContain('__Host-ledgerly_session=');
  expect(logout.headers()['set-cookie']).toMatch(/; secure/i);
  expect((await page.request.get(secureOrigin + '/api/ff/v1/accounts?limit=1')).status()).toBe(401);
  expect((await page.request.get(live + '/api/ff/v1/accounts?limit=1')).ok()).toBe(true);
  const localLogout = await page.request.post(live + '/api/session/disconnect', { headers: { Origin: live }, maxRedirects: 0 });
  expect(localLogout.status()).toBe(303);
  expect(localLogout.headers().location).toBe(live + '/');
  expect(localLogout.headers()['set-cookie']).toContain('ledgerly_session=');
  expect(localLogout.headers()['set-cookie']).not.toMatch(/; secure/i);
  expect((await page.request.get(live + '/api/ff/v1/accounts?limit=1')).status()).toBe(401);
  expect((await state(request)).writes).toEqual(before.writes);
});
