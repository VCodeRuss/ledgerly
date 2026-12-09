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

The final command creates a fresh, private temporary directory, copies allowlisted source files (no private env, launcher, Git history, node_modules, seed, or volumes), installs application dependencies from the existing root lockfile, and runs typecheck, lint, Vitest and a production build. Each check's real exit code is printed. It then starts two loopback-only production Next.js processes on dynamically selected ports: one with the existing demo mode enabled, one with demo disabled and its trusted upstream explicitly set to an in-memory test fixture bound to loopback. The session secret is random and the PAT is a fictional test string. No Docker commands run. Your existing Ledgerly at port 3001 and Firefly III at port 8080 may remain running. No external address, real token, database or existing data is needed. Never point these tests at a real server. The browser blocks requests outside the owned test origins; the fixture rejects unauthenticated calls. The fixture resets before each test and the runner stops only its own processes, then removes its private staging directory. If the build or any verification fails, the command exits nonzero. No existing environment file is modified.

Reports: `e2e/playwright-report/index.html` (after a browser run) and `e2e/test-results/`. Failed tests retain traces and screenshots. These contain fictional test data only in the intended runner. They are ignored by Git and excluded by the production Docker context. To open the report:

```powershell
Start-Process .\e2e\playwright-report\index.html
```

To rerun one test, the runner still builds and verifies the isolated application first:

```powershell
npm run --prefix e2e test -- --grep "transfer amounts"
```

## Optional mixed-origin HTTPS regression

The existing runner can additionally terminate HTTPS on an owned loopback port and forward requests to its isolated fixture application. Set `LEDGERLY_E2E_TLS_DIR` to a private **test-only** directory containing `fixture-cert.pem` and `fixture-key.pem` (self-signed, SAN IP 127.0.0.1). Never use a deployment key or install the certificate in a trust store. For example, with OpenSSL available:

```powershell
openssl req -x509 -newkey rsa:2048 -nodes -days 7 -subj "/CN=Ledgerly isolated fixture" -addext "subjectAltName=IP:127.0.0.1" -keyout fixture-key.pem -out fixture-cert.pem
```

Run the same isolated runner after setting the directory. Its optional test exercises mixed HTTP/HTTPS sessions, Secure/HttpOnly/SameSite cookies, per-host redirect and logout, and denial of cross-origin API/session/reconciliation writes. The test-only Chromium context ignores self-signed certificate validation; this verifies browser cookie behavior, not production TLS trust. The relay binds only loopback and forwards only to its owned Next.js process. It removes client-supplied forwarding headers. Without the directory the new TLS case is skipped. No fixture TLS material is included in application source or production images.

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

## Real Firefly account browser suite (M1.1/M1.2)

Run `npm run --prefix e2e test:accounts` from the repository root. The guarded integration harness must already be seeded and running; enter only its disposable PAT from port 18080. See `integration/README.md` for the workflow. This command runs targeted application checks and three real-backend Playwright scenarios, including exact persisted account metadata and all four guided liability actions. It does not replace the existing fixture suite. No credentials are passed to the browser, no application runtime config is changed, and no Docker volumes are deleted. Reports and screenshots are in the existing ignored report/result directories under `accounts-real`.

Account browser checks use a 15-second action/assertion timeout, a 30-second navigation/write-response timeout and a 150-second per-scenario limit. The runner prints synthetic account creation, save, movement selection and responsive screenshot steps. A failed scenario is not retried automatically. The direct Firefly ledger verification remains required after all browser scenarios pass.

### M1.3 account search and counterparty periods

`npm run --prefix e2e test:accounts` also runs the expense/revenue scenario. Reuses the guarded disposable Firefly instance and token; never use the personal token. The scenario creates three uniquely named accounts through the UI, seeds four synthetic dated entries through the managed API (rules and webhooks disabled), verifies search, rename, note preservation, notes editing, inclusive single-day filtering and invalid dates, and captures twelve additional responsive screenshots. The runner independently checks the saved metadata, exact amounts, transaction dates and account IDs, absence of duplicates, and unchanged synthetic cash and M0.3 fixture. The existing M1.1/M1.2 tests remain enabled. No new npm dependency.


M1.3 single-day compatibility: the UI keeps the chosen inclusive day and filters individual splits locally; the account-activity request alone uses the next calendar day as its upper bound. The real test seeds an adjacent-day entry to detect accidental inclusion. The fixture models strict upstream date validation.

## Budget month picker responsive regression (M1.3 follow-up)

Run `npm run --prefix e2e test -- --grep "budget month picker"` from the source root. The isolated fixture runner still installs locked dependencies, runs application checks and builds; only the five matching browser scenarios run. No Firefly token or Docker stack is needed. Tests cover 320, 375, 390, 768 and 1440 px in both themes, native input width (including room for the longest English month and calendar indicator), full month heading, stacked mobile controls, side-by-side wider controls, previous/next/reset, and horizontal overflow. Ten screenshots of the period card are attached to the HTML report in `e2e/playwright-report` for visual inspection. The geometry check is a layout regression guard, not a pixel-level proof of native text rendering on every OS or locale. These scenarios also run in the normal unfiltered fixture suite; the separate real account suite is unchanged.

### M1.4 — native status and ordering

`npm run --prefix e2e test:accounts` now runs six live browser scenarios (M1.1–M1.4) and the full ESLint gate. The two new scenarios cover archive/restore for every supported account group, the native inactive list, archived name filtering, metadata preservation, native position selection for assets and liabilities, read-back and displayed order. Only newly created synthetic account IDs are written. Firefly itself can renumber other accounts; the runner still verifies the original financial fixture. A native order value is not a permanent account identifier. Expense and revenue accounts have no native order field. The position editor offers only reported positions in the same native type (and liability subtype), does not send bulk updates, and refreshes the stored position after saving. Live execution is required to confirm liability order writes; the prior contract only explicitly exercised asset order writes. No production or personal database is used.

### M1.5 — account details

The live account runner now includes a seventh browser scenario. It checks historical balances of the original PHP and USD seeded accounts before and after their opening dates, preserves current balance display while changing the historical date, checks inclusive activity periods and empty states, and tests a new synthetic liability's signed historical balance. The seeded accounts are read-only in this test. A historical balance is the native end-of-day balance for the explicitly requested date, not a forecast or a local reconstruction; the existing four-week chart and the activity filter remain independent. Unknown/mismatched dates, currencies and unavailable values are not replaced by current balances. The fixture server supports explicit dated detail responses for its fixed sample dates only.

## M3.1c — C5 affected-route headless production baseline (opt-in)

Before changing account-detail or transaction-list UI, run `node --test e2e/c5-baseline.test.mjs`, then `npm run --prefix e2e c5:baseline` from the repository root. This is a separate, test-only runner; normal E2E and real-account tests are unchanged. Use a quiet laptop on a stable power plan; record power/display/background workload in `LEDGERLY_C5_CONTEXT` (no secrets). The runner requires the already-installed Playwright 1.60.0 Chromium, Git, tar, Node/npm, registry access for locked app dependencies and isolated Lighthouse 13.5.0. No PAT or Docker is needed. It fails rather than switch silently to another release, browser or Lighthouse version.

The runner verifies the exact v1.2.0 tag commit, archives only the known build inputs from that commit into an isolated temporary directory, installs the release lockfile, builds and starts a production demo bound to a dynamic loopback port. It does not check out/reset the current working tree, modify app dependencies, or contact the real/disposable Firefly instance. An owned loopback blocker replaces upstream settings, and any unexpected upstream request fails the benchmark. The synthetic account is Checking (ID 1). The transaction route uses `?period=This%20year` to include all 30 released synthetic journals; future runs must verify the same date range/population, not silently use an empty list. Verify the current calendar year matches the fixture year. Preflight checks loaded content and light theme at both viewports, before the measured runs. Each Lighthouse CLI invocation uses fresh headless Chromium, storage reset, explicit light preference header, simulated throttling, and the performance/accessibility categories. Desktop 1280×900/DPR1/1x CPU; mobile 412×823/DPR1.75/4x CPU. Three sequential runs per route/device (12 total). No parallel audits or automatic retry.

Raw JSON, metadata, validated-run list, median summary and local diagnostic logs are retained under `integration/.local/c5-v1.2.0-headless/`, created exclusively. Do not overwrite or delete failed attempts; review and authorize a distinct retry directory only if necessary. Successful completion requires 12 valid reports, matching browser identities/settings and expected document and account/activity GETs, finite scores/metrics and no unexpected upstream access. Save raw JSON even when a report fails validation. The script reports medians and score spreads; spread above five points requires review rather than cherry-picking. The summary is review-required, not automatic acceptance. Record actual theme/route/visual content from evidence as well; the configured light header and independent preflight do not establish visual equivalence for every audit. JS transferred bytes are the network-reported sum for Script resources, not an exact gzipped bundle-size measurement. Do not upload npm install or environment logs wholesale; upload the JSON reports/summary/metadata only, and share specific sanitized failure diagnostics if required.

This is a new route/device-specific headless CLI baseline, not a replacement for the accepted manual Chrome DevTools dashboard C5. Later comparisons must reproduce the same release-fixture workload, tool versions, browser, viewport, theme, cache, throttle and comparable power/load conditions; changes to CLI method or machine conditions need a new documented reference. A result below the final 90+ performance goal is a tracked baseline, not a final release pass. Investigate sustained cumulative regression beyond five points and material loss of later gains. Do not modify existing account-detail/transaction-list UI until the baseline is reviewed. Do not change production permissions or release anything.

### M3.1c follow-up — targeted mobile transaction repeat

The reviewed original v1.2.0 run had mobile transaction scores 86/82/80 (median 82, spread six); the other three series were accepted for consistency. Preserve all original reports. Run `node --test e2e/c5-baseline.test.mjs` then `npm run --prefix e2e c5:baseline -- --repeat-mobile` only under comparable actual power/load conditions. Set `LEDGERLY_C5_CONTEXT` to the original recorded description if still accurate; otherwise stop and report the changed conditions. The repeat binds all 15 original JSON files by SHA-256, checks the original summary, verifies matching machine/runtime, release, fixture, dependency locks/package versions, browser and preflight, and reruns only the three mobile transaction audits. The separate exclusive directory `integration/.local/c5-v1.2.0-headless-mobile-repeat/` preserves raw reports, metadata, summary and diagnostic logs. It never replaces the original reports or automatically accepts either series. The same four preflight checks are retained, but the preceding three desktop measured runs are omitted, so thermal/load equivalence is not proven. Review both series, including score spread and metrics, before selecting a reference; if still noisy or materially inconsistent, do not cherry-pick or silently accept the repeat. Upload only the six JSON files (three raw reports, metadata, validated runs and summary) in a ZIP. No production change or release.


### M3.1c repeat correction — JSON metadata comparison

The first mobile repeat stopped during dependency verification before any audit: persisted JSON omitted the root package's undefined `integrity` field, whereas the in-memory inventory contained that property. The corrected inventory omits undefined properties before strict comparison. The full lockfile SHA-256 and all package keys, versions and defined integrity values remain mandatory. Run `node --test e2e/c5-baseline.test.mjs` then `npm run --prefix e2e c5:baseline -- --repeat-mobile-corrected` with the original actual conditions. The corrected mode requires the original reviewed evidence and the previous failed summary (same release, zero runs, zero upstream requests, expected toolPackages error, no audit files). It creates the exclusive `integration/.local/c5-v1.2.0-headless-mobile-repeat-corrected/` directory, retains both prior directories and records the failed summary hash. No automatic retry. Upload only the six JSON files after completion. No production changes.

### M3.1c owner decision — baseline accepted

See [C5 affected-route performance reference](../docs/C5-BASELINE.md) for the owner-approved immutable medians, retained noisy repeat, evidence hashes and future comparison gates. M3.1c baseline capture is closed; do not rerun the v1.2.0 baseline for routine patch verification. The prior review flags remain part of the evidence.
