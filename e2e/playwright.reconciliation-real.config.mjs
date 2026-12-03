import {defineConfig} from '@playwright/test';
import base from './playwright.accounts.config.mjs';
if(process.env.PARITY_PREVIEW_REAL!=='1'||process.env.PARITY_BROWSER_EMAIL!=='parity-b72db7be9a051345@example.com')throw Error('Use the guarded original disposable preview runner.');
export default defineConfig({...base,testMatch:'**/reconciliation-real.spec.mjs',outputDir:'test-results/reconciliation-real',reporter:[['list']],use:{...base.use,locale:'en-US',trace:'off',video:'off',screenshot:'off'}});
