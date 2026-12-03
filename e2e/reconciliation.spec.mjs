import { test, expect } from '@playwright/test';

const live = process.env.E2E_LIVE;
const fixture = process.env.E2E_FIXTURE;
const auth = { 'x-fixture-control': process.env.E2E_CONTROL };
const range = { start: '2025-06-01', end: '2025-06-30' };
async function control(request, action, data) {
  expect((await request.post(`${fixture}/__test/${action}`, { headers: auth, data })).status()).toBe(204);
}
async function state(request) {
  const r = await request.get(`${fixture}/__test/state`, { headers: auth });
  expect(r.ok()).toBeTruthy();
  return r.json();
}
async function open(page, context, request, scenario, theme = 'light') {
  await control(request, 'reset');
  await control(request, 'reconciliation', { scenario });
  const before = await state(request);
  await context.addCookies([{ name: 'ledgerly_theme', value: theme, url: live }]);
  await page.goto(live);
  await page.getByLabel('Firefly III URL').fill(fixture);
  await page.getByLabel('Personal Access Token').fill(process.env.E2E_TOKEN);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page).toHaveURL(`${live}/dashboard`);
  await page.goto(`${live}/accounts/${before.statement.id}`);
  await expect(page.getByRole('heading', { name: before.accounts.find(a => a.id === before.statement.id).attributes.name, exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(page.getByRole('region', { name: 'Reconciliation preview' })).toHaveCount(0);
  expect((await state(request)).statement.requests).toEqual([]);
  return before;
}
async function panel(page, ending = '100.00') {
  await page.getByRole('button', { name: 'Reconcile', exact: true }).click();
  const p = page.getByRole('region', { name: 'Reconciliation preview' });
  await p.getByLabel('Statement start', { exact: true }).fill(range.start);
  await p.getByLabel('Statement end', { exact: true }).fill(range.end);
  await p.getByLabel(/Statement ending balance/).fill(ending);
  return p;
}
async function load(p) { await p.getByRole('button', { name: 'Load statement', exact: true }).click(); }
const diff = p => p.getByTestId('reconciliation-difference');
const native = p => p.getByRole('link', { name: 'Open Firefly III reconciliation' });
async function unchanged(request, before, browserWrites, errors) {
  const after = await state(request);
  expect(after.transactions).toEqual(before.transactions);
  expect(after.accounts).toEqual(before.accounts);
  expect(after.writes).toEqual(before.writes);
  expect(after.requests.filter(r => r.method !== 'GET')).toEqual([]);
  expect(browserWrites).toEqual([]);
  expect(errors).toEqual([]);
}
async function link(p, id) {
  await expect(native(p)).toHaveAttribute('href', `${fixture}/accounts/reconcile/${id}/index/${range.start}/${range.end}`);
  await expect(native(p)).toHaveAttribute('rel', 'noopener noreferrer');
}
async function readOnly(p) {
  await expect(p.getByRole('button', { name: /apply|undo|save|correction/i })).toHaveCount(0);
  await expect(p.getByRole('region', { name: 'Batch reconciliation verification' })).toHaveCount(0);
  await expect(p.getByText('Read-only preview. Selections are not saved. Applying reconciliation flags is not available here yet.', { exact: true })).toBeVisible();
}
const observations = new WeakMap();
test.beforeEach(async ({ context, page }) => {
  const browserWrites = [], errors = [];
  observations.set(page, { browserWrites, errors });
  page.on('request', r => { if (new URL(r.url()).pathname.startsWith('/api/ff/') && r.method() !== 'GET') browserWrites.push(r.method()); });
  page.on('pageerror', e => errors.push(e.message));
  await context.route('**/*', r => new URL(r.request().url()).origin === live ? r.continue() : r.abort());
});
const finish = (page, request, before) => { const { browserWrites, errors } = observations.get(page); return unchanged(request, before, browserWrites, errors); };
for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) for (const theme of ['light', 'dark']) {
  test(`split exact / shortfall / excess / stale selection ${viewport.width}px ${theme}`, async ({ page, context, request }) => {
    await page.setViewportSize(viewport);
    const before = await open(page, context, request, 'split', theme);
    const p = await panel(page);
    await load(p);
    await expect(p.getByText('0 of 2 selected', { exact: true })).toBeVisible();
    const first = p.getByRole('checkbox', { name: /Statement first journal/ });
    const second = p.getByRole('checkbox', { name: /Statement second journal/ });
    await first.check();
    await expect(second).not.toBeChecked();
    await expect(diff(p)).toHaveText('-$40.00');
    await link(p, '1');
    await second.check();
    await expect(diff(p)).toHaveText('$0.00');
    await expect(p.getByText(/Statement balances match/)).toBeVisible();
    await expect(native(p)).toHaveCount(0);
    await p.getByLabel(/Statement ending balance/).fill('90');
    await expect(diff(p)).toHaveText('$10.00');
    await link(p, '1');
    await p.getByLabel(/Statement ending balance/).fill('99.999');
    await expect(diff(p)).toHaveText('0.001 USD');
    await p.getByLabel(/Statement ending balance/).fill('not a number');
    await expect(diff(p)).toHaveCount(0);
    await p.getByLabel(/Statement ending balance/).fill('100');
    await expect(diff(p)).toHaveText('$0.00');
    await readOnly(p);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
    await p.getByLabel('Statement end', { exact: true }).fill('2025-06-29');
    await expect(diff(p)).toHaveCount(0);
    await expect(p.getByRole('checkbox')).toHaveCount(0);
    await page.getByRole('button', { name: 'Close reconciliation' }).click();
    await expect(p).toHaveCount(0);
    const reopened = await panel(page);
    await expect(reopened.getByRole('checkbox')).toHaveCount(0);
    await load(reopened);
    await expect(reopened.getByText('0 of 2 selected', { exact: true })).toBeVisible();
    const after = await state(request);
    expect(after.statement.requests.length).toBeGreaterThanOrEqual(2);
    expect(after.statement.requests.every(q => q.type === 'all' && q.start === range.start && q.end === range.end)).toBeTruthy();
    await finish(page, request, before);
  });
}
test('non-primary PHP remains native currency', async ({ page, context, request }) => {
  const before = await open(page, context, request, 'php');
  const p = await panel(page, '22');
  await expect(p.getByLabel('Statement ending balance (PHP)')).toBeVisible();
  await load(p);
  await p.getByRole('checkbox', { name: /Peso deposit/ }).check();
  await expect(diff(p)).toHaveText('-₱2.00');
  await link(p, '90');
  await readOnly(p);
  await finish(page, request, before);
});
test('51 journals use complete API pagination and preserve independent selection across pages', async ({ page, context, request }) => {
  const before = await open(page, context, request, 'pagination');
  const p = await panel(page, '51');
  await load(p);
  await expect(p.getByRole('checkbox')).toHaveCount(50);
  await p.getByRole('checkbox', { name: /Statement item 1 .*Journal #8100/ }).check();
  await p.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(p.getByRole('checkbox')).toHaveCount(1);
  await p.getByRole('checkbox', { name: /Statement item 51/ }).check();
  await expect(p.getByText('2 of 51 selected')).toBeVisible();
  await p.getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(p.getByRole('checkbox', { name: /Statement item 1 .*Journal #8100/ })).toBeChecked();
  await p.getByRole('button', { name: 'Select all', exact: true }).click();
  await expect(diff(p)).toHaveText('$0.00');
  await p.getByRole('button', { name: 'Clear selection', exact: true }).click();
  await expect(diff(p)).toHaveText('-$51.00');
  expect((await state(request)).statement.requests.map(q => q.page)).toEqual(['1', '2']);
  await finish(page, request, before);
});
for (const scenario of ['unsupported', 'incomplete', 'failed']) {
  test(`${scenario} statement fails closed and exposes no partial totals`, async ({ page, context, request }) => {
    const before = await open(page, context, request, scenario);
    const p = await panel(page);
    await load(p);
    if (scenario === 'unsupported') await expect(p.getByText('Statement preview unavailable', { exact: true })).toBeVisible();
    else await expect(p.getByRole('alert')).toBeVisible();
    await expect(p.getByRole('checkbox')).toHaveCount(0);
    await expect(diff(p)).toHaveCount(0);
    await expect(p.getByText('PRIVATE_STATEMENT_ERROR', { exact: false })).toHaveCount(0);
    await link(p, '1');
    await readOnly(p);
    await finish(page, request, before);
  });
}
test('invalid inputs do not read; empty verified period shows exact zero', async ({ page, context, request }) => {
  const before = await open(page, context, request, 'empty');
  const p = await panel(page, '1e3');
  await load(p);
  await expect(p.getByRole('alert')).toBeVisible();
  expect((await state(request)).statement.requests).toEqual([]);
  await p.getByLabel(/Statement ending balance/).fill('0');
  await p.getByLabel('Statement end', { exact: true }).fill('2025-05-31');
  await load(p);
  await expect(p.getByRole('alert')).toBeVisible();
  expect((await state(request)).statement.requests).toEqual([]);
  await p.getByLabel('Statement end', { exact: true }).fill(range.end);
  await load(p);
  await expect(p.getByText('No eligible activity in this period.', { exact: true })).toBeVisible();
  await expect(diff(p)).toHaveText('$0.00');
  await finish(page, request, before);
});
test('archived asset and expense account have no reconciliation entry point', async ({ page, context, request }) => {
  const before = await open(page, context, request, 'archived');
  await expect(page.getByRole('button', { name: 'Reconcile', exact: true })).toHaveCount(0);
  await page.goto(`${live}/accounts/4`);
  await expect(page.getByRole('heading', { name: 'Groceries and retail', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reconcile', exact: true })).toHaveCount(0);
  await finish(page, request, before);
});

test('history shows only the reconciled split and makes no writes', async ({ page, context, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const before = await open(page, context, request, 'unsupported', 'dark');
  const p = await panel(page);
  const history = p.getByRole('region', { name: 'Reconciliation history' });
  await expect(p.getByRole('region', { name: 'Recorded reconciliation undo' })).toHaveCount(0);
  expect((await state(request)).statement.requests).toEqual([]);
  await history.getByRole('button', { name: 'Load history', exact: true }).click();
  await expect(history.getByText('Statement second journal', { exact: true })).toBeVisible();
  await expect(history.getByText('Statement first journal', { exact: true })).toHaveCount(0);
  await expect(history.getByText(/Transaction date: 2025-06-15.*Journal #8101/)).toBeVisible();
  await expect(history.getByText('+40.00 USD', { exact: true })).toBeVisible();
  await expect(history.getByText(/Reconciliation date, actor and statement session are unknown/)).toBeVisible();
  await expect(history.getByRole('link', { name: 'Review history in Firefly III' })).toHaveAttribute('href', `${fixture}/accounts/reconcile/1/index/${range.start}/${range.end}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
  await p.getByLabel('Statement end', { exact: true }).fill('2025-06-29');
  await expect(history.getByText('Statement second journal', { exact: true })).toHaveCount(0);
  await finish(page, request, before);
});

for (const scenario of ['incomplete', 'failed', 'empty']) {
  test(`history ${scenario} distinguishes unavailable from verified empty`, async ({ page, context, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const before = await open(page, context, request, scenario);
    const p = await panel(page);
    const history = p.getByRole('region', { name: 'Reconciliation history' });
    await history.getByRole('button', { name: 'Load history', exact: true }).click();
    if (scenario === 'empty') {
      await expect(history.getByText('No verified reconciled journals or correction entries in this period.', { exact: true })).toBeVisible();
      await expect(history.getByRole('alert')).toHaveCount(0);
    } else {
      await expect(history.getByRole('alert')).toContainText('History unavailable.');
      await expect(history.getByText(/No verified reconciled journals/)).toHaveCount(0);
    }
    await expect(history.getByText(/Journal #/)).toHaveCount(0);
    await expect(history.getByText(/PRIVATE_STATEMENT_ERROR/)).toHaveCount(0);
    await expect(history.getByRole('link', { name: 'Review history in Firefly III' })).toHaveAttribute('href', `${fixture}/accounts/reconcile/1/index/${range.start}/${range.end}`);
    await finish(page, request, before);
  });
}

test('demo and ordinary fixture cannot authorize apply or undo routes', async ({ request }) => {
  await control(request, 'reset');
  const before = await state(request);
  for (const origin of [live, process.env.E2E_DEMO]) for (const action of ['review', 'confirm', 'recover', 'undo-review', 'undo-confirm', 'undo-recover']) {
    const response = await request.post(`${origin}/api/reconciliation/flag`, { headers: { Origin: origin }, data: { accountId: '1', action, confirmed: true, reviewId: 'synthetic' } });
    expect(response.status()).toBe(404);
  }
  await unchanged(request, before, [], []);
});


test('ordinary and demo cannot authorize batch reconciliation routes', async ({ request }) => {
  await control(request, 'reset');
  const before = await state(request);
  for (const origin of [live, process.env.E2E_DEMO]) for (const action of ['inspect', 'review-apply', 'review-undo', 'cancel', 'confirm', 'recover']) {
    const response = await request.post(`${origin}/api/reconciliation/batch`, { headers: { Origin: origin }, data: { accountId: '1', action } });
    expect(response.status()).toBe(404);
  }
  await unchanged(request, before, [], []);
});
