import { defineConfig } from '@playwright/test';
import base from './playwright.config.mjs';

if (process.env.LEDGERLY_RELEASE_SCREENSHOTS === '1' || process.env.LEDGERLY_BASELINE_AUDIT === '1') throw Error('Use the dedicated headless reconciliation verification.');
export default defineConfig({ ...base, testMatch: '**/reconciliation.spec.mjs', outputDir: 'test-results/reconciliation',
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/reconciliation' }]] });
