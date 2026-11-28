import { test, expect } from '@playwright/test';
const live = process.env.E2E_LIVE;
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
  await context.route('**/*', route => [live, demo].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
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
      await expect(d.getByText('Enter the amount in the other currency.', { exact: true })).toBeVisible();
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
