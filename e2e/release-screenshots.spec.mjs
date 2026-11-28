import { test, expect } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Only the isolated demo server is permitted. Never connect a PAT or a live ledger.
const demo = new URL(process.env.E2E_DEMO).origin;
const output = join(dirname(fileURLToPath(import.meta.url)), 'release-screenshots');
for (const [device, viewport] of Object.entries({ desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } })) {
  test(`release demo screenshots ${device}`, async ({ page, context }) => {
    await page.setViewportSize(viewport);
    await context.route('**/*', route => new URL(route.request().url()).origin === demo ? route.continue() : route.abort());
    const { mkdir } = await import('node:fs/promises');
    await mkdir(output, { recursive: true });
    const dir = await mkdtemp(join(output, `${device}-`));
    for (const theme of ['light', 'dark']) {
      await page.goto(`${demo}/budgets`);
      await expect(page.getByText('Demo mode · Read-only sample data', { exact: true })).toBeVisible();
      await page.getByLabel('Color theme').selectOption(theme);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      // Ignore hidden duplicates and wait for the active month control to settle.
      const budgetMonth = page.getByLabel('Budget month', { exact: true }).filter({ visible: true });
      await expect(budgetMonth).toHaveCount(1);
      await budgetMonth.fill('2026-11');
      await expect(page.getByRole('heading', { name: 'Groceries', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'New budget', exact: true })).toBeDisabled();
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(dir, `budgets-${theme}.png`), animations: 'disabled' });
      await page.goto(`${demo}/dashboard`);
      await expect(page.getByText('Demo mode · Read-only sample data', { exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.getByLabel('Chart and cash-flow currency')).toBeEnabled();
      await expect(page.locator('[role="status"][aria-label^="Loading"]')).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(dir, `dashboard-${theme}.png`), animations: 'disabled' });
    }
    console.log(`Demo screenshot directory: ${dir}`);
  });
}
