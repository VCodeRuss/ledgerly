import { defineConfig, devices } from '@playwright/test';
const origin=process.env.PARITY_BROWSER_ORIGIN??'';
const url=new URL(origin||'http://invalid.invalid');
if(url.origin!==origin||url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||['3000','3001','3010','8080','8082','18080'].includes(url.port))throw Error('Use the guarded disposable account browser runner.');
if(!/^[a-f0-9]{12}$/.test(process.env.PARITY_BROWSER_RUN??'')||!/^parity-[a-f0-9]{16}@example\.com$/.test(process.env.PARITY_BROWSER_EMAIL??''))throw Error('Disposable run identity required.');
export default defineConfig({testDir:'.',testMatch:'**/accounts-real.spec.mjs',outputDir:'test-results/accounts-real',fullyParallel:false,workers:1,retries:0,timeout:150000,expect:{timeout:15000},reporter:[['list'],['html',{open:'never',outputFolder:'playwright-report/accounts-real'}]],use:{...devices['Desktop Chrome'],baseURL:origin,serviceWorkers:'block',actionTimeout:15000,navigationTimeout:30000,trace:'off',video:'off',screenshot:'only-on-failure'}});
