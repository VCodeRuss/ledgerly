import { defineConfig, devices } from '@playwright/test';

for (const key of ['E2E_LIVE', 'E2E_DEMO', 'E2E_FIXTURE']) {
  const url = new URL(process.env[key] || 'http://invalid.invalid');
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.pathname !== '/' || url.username || url.password || url.search || url.hash) throw Error('Use the isolated E2E runner, never an external URL.');
}
if (!process.env.E2E_CONTROL || process.env.E2E_TOKEN !== 'ledgerly-e2e-fictional-token') throw Error('Fixture configuration required.');
const secureOrigin = process.env.E2E_HTTPS;
if (secureOrigin) {
  const url = new URL(secureOrigin);
  if (url.protocol !== 'https:' || url.hostname !== '127.0.0.1' || !url.port || url.origin !== secureOrigin || url.port === new URL(process.env.E2E_LIVE).port) throw Error('Use only the isolated HTTPS fixture.');
}
const capture = process.env.LEDGERLY_RELEASE_SCREENSHOTS === '1';
export default defineConfig({
  testDir: '.', testMatch: capture ? '**/release-screenshots.spec.mjs' : '**/ledgerly.spec.mjs',
  outputDir: capture ? 'release-capture-results' : 'test-results',
  fullyParallel: false, workers: 1, retries: 0, timeout: 90000,
  expect: { timeout: 15000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: capture ? 'release-capture-report' : 'playwright-report' }]],
  use: { ...devices['Desktop Chrome'], baseURL: process.env.E2E_LIVE, serviceWorkers: 'block', ignoreHTTPSErrors: Boolean(secureOrigin), trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});
