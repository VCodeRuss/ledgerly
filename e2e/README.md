# T4.4 — End-to-end verification

The source of truth is SPEC.md revision 1.3, Sections 10–11. The application, proxy, business logic, production image and existing development stack are unchanged. This suite is test-only. Implementation delivery is not acceptance.

## Run on Windows (PowerShell)

From the Ledgerly source root after synchronizing the E2E lockfile:

```powershell
node --version
npm ci --prefix e2e --no-audit --no-fund
npm run --prefix e2e install:browser
npm run --prefix e2e test:fixture
npm run --prefix e2e test
```

Use Node 22.12+ as required by the main application. Playwright is separately pinned to 1.60.0, the version used for the successful owner browser run. The main application dependencies are unchanged. Use the owner-generated `e2e/package-lock.json` from that run and `npm ci --prefix e2e` for reproducible installs. The reconstructed candidate lacks that lockfile until the owner supplies it; do not release before synchronizing and reviewing it. On Node versions affected by older Playwright ZIP-extraction hangs, keep the upgraded pin. If using a custom browser cache, set `PLAYWRIGHT_BROWSERS_PATH` consistently for browser installation and tests. Chromium is a test browser, not a production dependency.

The final command creates a fresh, private temporary directory, copies allowlisted source files (no private env, launcher, Git history, node_modules, seed, or volumes), installs application dependencies from the existing root lockfile, and runs typecheck, lint, Vitest and a production build. Each check's real exit code is printed. It then starts two loopback-only production Next.js processes on dynamically selected ports: one with the existing demo mode enabled, one with demo disabled and its trusted upstream explicitly set to an in-memory test fixture bound to loopback. The session secret is random and the PAT is a fictional test string. No Docker commands run. Your existing Ledgerly at port 3001 and Firefly III at port 8080 may remain running. No external address, real token, database or existing data is needed. Never point these tests at a real server. The browser blocks requests outside the two owned test origins; the fixture rejects unauthenticated calls. The fixture resets before each test and the runner stops only its own processes, then removes its private staging directory. If the build or any verification fails, the command exits nonzero. No existing environment file is modified.

Reports: `e2e/playwright-report/index.html` (after a browser run) and `e2e/test-results/`. Failed tests retain traces and screenshots. These contain fictional test data only in the intended runner. They are ignored by Git and excluded by the production Docker context. To open the report:

```powershell
Start-Process .\e2e\playwright-report\index.html
```

To rerun one test, the runner still builds and verifies the isolated application first:

```powershell
npm run --prefix e2e test -- --grep "transfer amounts"
```

## Automated scope

- Interactive connect, invalid PAT, encrypted HttpOnly/SameSite session, origin rejection and production CSP header; restart the owned Next.js server while the fixture stays alive.
- Expense create, description filter, rejected edit (rollback and sanitized error), successful edit, cancel and delete; income and split expense regression.
- USD/PHP transfer in both directions and same-currency transfer; validation and edit/readback of independent decimal amounts.
- Enable PHP, select primary, reload, protect primary from disable; create/edit/disable/type-confirm-delete custom currency, preserving unrelated records.
- Native USD and PHP totals together, chart selection, conversion-preference fallback label.
- Budget and period-limit create/edit/delete with cancellation and preservation; read API failure and retry.
- Subscription definition create/edit/delete; linked expense read in payment history, reassignment, unrelated edit and unlink, no duplicate group.
- Existing demo mode read-only, budget and search at 1440x900 and 390x844, light/dark persistence, document horizontal overflow and blocked write.

The fixture stores submitted decimal strings and returns explicit synthetic read values. It is not a Firefly III implementation: it does not compute real balances, exchange rates, rule effects, payment statuses or scheduled transactions. Its tests cannot establish Firefly III compatibility. Unknown fixture routes fail rather than silently forward. The current suite does not automate every account/category/tag/goal/recurrence/rule lifecycle, all browser accessibility/keyboard interactions, Lighthouse or Docker acceptance. Those remain manual checks below and should not be marked passed merely because Playwright passes.

## Remaining stock Firefly III acceptance (manual, disposable only)

Use only your existing disposable Firefly III stack. Do not use real financial data. Use a locally entered disposable token if needed, never send it in a chat/log or put it into these tests. No seeding, migration, or volume removal is required. Create clearly named disposable test records, record their IDs privately, and remove only those records if cleanup is desired. Do not alter existing records just to test deletion.

| Check | Expected result |
|---|---|
| T4.3 production startup, clean checkout, restart, native cron | Follow the production README; record actual results, including backend unchanged. |
| USD → PHP and PHP → USD transfers | Create, reload, compare both exact amounts and account movements with Firefly III; edit, cancel and delete only the test transfers. Same-currency, income and split flows still work. |
| Currency management | Enable PHP if disabled; set primary, reload and verify original records unchanged. Verify custom currency precision, edit name/symbol and typed deletion of an unused disabled definition. Do not disable a used currency or remove historical definitions. |
| Native net worth | Compare every native currency total and as-of date with backend summary; verify chart selection leaves totals intact. Confirm converted/unavailable summary fallback is explicitly labeled, not a converted net worth. |
| Budget/limit and subscription CRUD | Create/edit/refresh, cancel then delete disposable definitions. Backend rejection must leave the old state intact. Verify dependent records retained. |
| Categories/tags | Create, rename, reload, cancel and safely delete only disposable unused records; check unrelated associations. |
| Accounts | Create/edit/archive a disposable account, refresh; confirm history remains intact. Archive is the default, not forced deletion. |
| Goals | Create in correct native currency, update allocation/metadata, cancel and delete a disposable goal; compare account allocation and unrelated goals. |
| Recurring transactions | Create/edit/cancel/delete a disposable schedule, confirm previous transactions remain; verify native backend cron separately. |
| Rules/groups | Create/edit/preview against only synthetic records; test safe deletion of a rule and empty group. Do not execute broad rules against existing records. |
| Subscription payment linking | Create and link a disposable expense; reassign/unlink, refresh and compare actual linked history and payment status. Confirm no extra transaction or balance movement solely from linking. |
| UI/security | Desktop/mobile and light/dark, keyboard navigation and focus, console/CSP, no clipping; verify HTTPS cookie flags on HTTPS deployment. Record existing mobile Lighthouse exception (77 vs 90 target). |

Record actual pass/fail/not run for each item. Do not publish or tag until the T4B.2 gate and owner approval. Do not paste financial data, PATs, session cookies, `.env` files or authorization headers into issue reports.

## Release screenshots (opt-in)

See the release checklist. Set `LEDGERLY_RELEASE_SCREENSHOTS=1` only for the separate capture run, then remove it. Normal E2E runs still select the original 12 scenarios. Screenshot capture uses the demo process created by the isolated runner, not your existing port 3001. Its reports are separate from the normal acceptance report.
