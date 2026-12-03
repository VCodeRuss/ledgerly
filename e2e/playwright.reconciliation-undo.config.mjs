import {defineConfig} from '@playwright/test';
import base from './playwright.accounts.config.mjs';
if(process.env.PARITY_UNDO_REAL!=='1'||process.env.PARITY_BROWSER_EMAIL!=='parity-b72db7be9a051345@example.com')throw Error('Use the gated M3.3b disposable runner.');
export default defineConfig({...base,testMatch:'**/reconciliation-undo-real.spec.mjs',outputDir:'test-results/reconciliation-undo',timeout:480000,retries:0,reporter:[['list']],use:{...base.use,locale:'en-US',trace:'off',video:'off',screenshot:'off'}});
