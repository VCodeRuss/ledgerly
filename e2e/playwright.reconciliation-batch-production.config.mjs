import {defineConfig} from '@playwright/test';
import base from './playwright.accounts.config.mjs';
if(process.env.PARITY_BATCH_PRODUCTION!=='1'||process.env.PARITY_BROWSER_EMAIL!=='parity-b72db7be9a051345@example.com'||!['apply','undo'].includes(process.env.PARITY_BATCH_PHASE))throw Error('Use the guarded production browser runner.');
export default defineConfig({...base,testMatch:'**/reconciliation-batch-production.spec.mjs',outputDir:'test-results/reconciliation-batch-production',timeout:900000,retries:0,reporter:[['list']],use:{...base.use,locale:'en-US',trace:'off',video:'off',screenshot:'off'}});
