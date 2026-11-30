# M0.3 — Disposable Firefly integration harness

This is developer tooling only. It does not start Ledgerly, publish images, modify Firefly, or use the personal or ordinary development configurations. It runs on Node.js 22+ and Docker Desktop (Linux containers), no npm install required.

## Start and seed

From `C:\ledgerly\ledgerly` in interactive PowerShell:

```powershell
node integration/harness.mjs up
```

The script creates a unique `ledgerly-parity-test-<random>` project with its own network, database, upload volume and secrets. Firefly is pinned to `fireflyiii/core:version-6.7.8`; MariaDB uses the 11.4 LTS series tag (not a digest). Only Firefly's loopback port 18080 is exposed. The test project intentionally has no cron service. It never uses your existing `.env` files or test/personal tokens.

When the command displays the generated synthetic email, open `http://localhost:18080` in a separate Chrome Incognito window (to avoid browser cookie conflicts). Register that exact email using a fresh test password. Skip the initial-account wizard or set its initial balances to zero, so no transactions exist. In Profile > Remote access and tokens, create a personal access token for this disposable user. Paste it into the hidden prompt in the running PowerShell terminal and press Enter. Do not send it in chat, save it in source files, or use your real token. The token remains in process memory and is only sent to the verified loopback test instance.

First-time identity setup is interactive because we are using Firefly's supported registration and token UI, not an unverified internal provisioning command. The script checks the version and exact generated account email before any writes. If the port is already used, do not stop unknown services or change Compose to reuse another instance. Report the error.

Seed records are deliberately small and deterministic, dated January 2025. Two asset accounts with opening balances (PHP 1000.00, USD 50.00), one revenue and one expense account; deposit PHP 500.00, withdrawal PHP 125.25, split withdrawal PHP 10.00 and 15.75, transfer PHP 100.00 -> USD 2.00. Expected closing balances on 2025-01-31: PHP 1249.00 and USD 52.00. No rules or webhooks fired. This is a smoke fixture, not coverage of all parity workflows. More fixtures/tests will be added as the relevant tasks arrive.

The script checks API round trips and exact decimal amounts. It refuses pre-existing transactions before seeding, and ordinary `up` will not re-seed after a partial run. The explicit `retry` command below may resume a currency-only setup failure. An already seeded `up` starts/reuses the test project and only checks the fixture.

## Retry an interrupted currency-only setup

```powershell
node integration/harness.mjs retry
```

Use the existing disposable account and token. The command requires a recorded run in the seeding phase, a running and verified owned backend, and the same identity gate as `up`. The seed routine refuses to write if any transactions or fixture accounts already exist. It reuses currency definitions that were created or enabled in the previous attempt. If the fixture guard rejects the retry, use the guarded `down` and `up` commands for a new disposable run; do not bypass the guard.

## Recheck without writing

```powershell
node integration/harness.mjs check
```

Supply the same disposable token locally (or create a new one). This does not start stopped containers or write financial records. Leave the test project running if you want to inspect Firefly's native UI. In the January 2025 date range, inspect the two `Parity M03` asset balances and the split/FX transfer if desired.

## Tear down

```powershell
node integration/harness.mjs down
```

**Destroys only this recorded disposable run, including its two volumes.** The command verifies the saved project ID, Docker context, Compose content hash, labels, mounts, volume/network ownership and checks for foreign containers on the network before cleanup. It does not call global prune, touch other projects or delete their volumes. If no state exists, it removes nothing. If any ownership check fails, stop and report it. Do not override the checks. A subsequent `up` creates a different empty project and requires a new synthetic login/token.

State lives in `integration/.local/` (ignored by Git; also outside the existing Docker build allowlist). It contains generated **test** infrastructure credentials, not the PAT. Keep this directory private and out of any release archive. Do not delete it manually while the test project exists, because teardown uses its ownership record. Do not edit Compose or run these services manually.

## Fast checks (no Docker)

```powershell
node --test integration/seed.test.mjs
```

These are mock-based checks of fixture construction, pagination, precision, identity rejection and balance/FX assertions; they do not prove real API behavior.

## Current verification status

- Node 22 syntax checks and 7 mock-based checks: run successfully in the authoring environment for the HTTP 415 fix.
- Nine method/path combinations checked against the archived, upstream-hash-verified Firefly 6.7.8 YAML.
- Compose structure inspected statically; Docker Compose rendering, Windows terminal prompt, real API and cleanup: not run here (no Docker).
- M0.3 owner acceptance requires the real smoke result and isolated teardown on the owner's PC. M0.2 live gap register closure remains outstanding. No feature work authorized by this patch.

## M1.1: asset-account API contract checks

After the M0.3 fixture passes, run from the repository root:

```powershell
node integration/harness.mjs asset-fields
```

Use the existing disposable user's PAT at the hidden local prompt (or create a new PAT for that user at port 18080). No reset is required. The command requires the recorded, seeded, running project, applies the existing Docker ownership/identity/version gates, checks the original fixture, and creates uniquely named synthetic asset accounts. It tests create/read/update round trips, all five asset roles, credit-card payment dates, bank identifiers, virtual balance, notes, active status, net-worth inclusion and order. It checks that single-field edits preserve other returned fields, including the original opening balance and currency. It also checks clearing nullable fields with null, then tries empty string if needed. Date comparison uses the calendar date; money comparison uses exact integer cents for these PHP fixtures. A REVIEW result is useful contract evidence, not necessarily a Firefly bug: some fields may have backend normalization or restrictions. The probe prints no credentials or response bodies. It rechecks the original M0.3 fixture after the checks; the new M1.1 synthetic accounts are left in the disposable instance for inspection. Each run uses a fresh random prefix, so no previous probe accounts are edited. No application or proxy changes are in this patch.

Fast mock-only check:

```powershell
node --test integration/seed.test.mjs integration/asset-contract.test.mjs
```

Owner verification of the live contract is required before implementing the asset form. Schema presence alone is not proof of supported writes.

## M1.2 liability contract (before UI implementation)

With the already seeded disposable harness running, execute:

```powershell
node integration/harness.mjs liability-fields
```

Use a token from the recorded synthetic account on port 18080 only. No reset or new account registration is required. The command inherits the same Docker ownership, pinned-version, identity and port checks as `asset-fields`. The original M0.3 fixture is checked before and after.

The probe creates up to eleven uniquely named PHP accounts, and up to four ordinary transaction groups. It tests all three liability types in both directions, interest metadata changes, classification changes, unrelated-field preservation, and opening-value edits on isolated synthetic accounts before ordinary activity. It observes `opening_balance`, `current_balance`, and `debt_amount` separately, including the actual returned signs and opening dates. These observations do not certify that the opening amount or debt amount has the expected meaning; inspect them before implementing controls. Direction is create-only for now because the pinned AccountUpdate schema omits it. No interest calculation, cross-currency liability movement, deletion, or speculative type-conversion fallback is attempted.

Cash movement candidates are a deposit from liability to asset, and a withdrawal from asset to liability. The names differ according to liability direction (borrow/repay or lend/receive). The probe checks returned transaction group and split fields and both signed balance deltas. The real API can disagree with the mock; `REVIEW` is meaningful evidence, not a request to reset anything. Borrowing/repayment entries may affect native income/expense reports; this probe does not validate those reports. The UI must disclose Firefly's native treatment and reporting parity remains for M4. Each invocation leaves newly created probe records for inspection; do not rerun unnecessarily. No financial data or token should be shared.

Run the offline regression tests with:

```powershell
node --test integration/seed.test.mjs integration/asset-contract.test.mjs integration/liability-contract.test.mjs
```

### M1.2 live observations and implementation decisions (Firefly 6.7.8)

Owner run: 21/27 checks passed. Both attempts to edit liability opening amount/date returned HTTP 500. Keep direction and opening details read-only after creation; all six type/direction combinations created successfully, zero openings can return absent opening date/amount, and signed `current_balance` and nonnegative `debt_amount` are displayed separately. Classification and interest edits passed for both directions. All four guided movements produced the expected signed balance changes (cash 1000 → 1040 → 1025 → 985 → 1000; payable 0 → −40 → −25; receivable 0 → 40 → 25). The original PHP/USD fixture was preserved. The four amount-field warnings were from a comparator that did not normalize `amount`; this patch fixes that comparator and logs only safe decimal values. The original output alone cannot prove amount string equivalence. The guided UI now compares exact decimal values on read-back; an unconfirmed write must not be repeated until existing transactions are inspected. Use Firefly's editor to correct existing liability movements until the general editor has a safe liability-counterparty workflow. Do not rerun opening edit probes just to clear the known warnings. Cross-currency liability transactions and reporting treatment remain deferred.

## M1.1/M1.2 browser verification (real Firefly)

From the source root, after applying the M1.2 automated-verification update:

```powershell
npm run --prefix e2e test:accounts
```

Uses the existing running, seeded parity harness at port 18080. Enter its disposable PAT at the hidden prompt. The harness rejects any other identity or Docker project and rechecks the M0.3 fixture. No resets or other Docker writes are performed. The runner creates a private temporary copy of the application, installs the locked dependencies, type-checks, runs the four targeted Vitest files, checks copy and builds. It launches an isolated managed-auth Next.js server on a dynamic loopback port with the verified disposable PAT only in that server's process environment (not in source, test processes, command-line arguments or browser). It runs three Playwright scenarios against real Firefly through Ledgerly. The browser blocks other origins. A direct independent Firefly read verifies five test account balances and four unique movements at the end, and the original fixture is checked again. Temporary app/build removed in normal cleanup; the synthetic accounts are retained for inspection under a unique run prefix. Reruns use new names. Never point at personal or everyday development Firefly.

Reports: `e2e/playwright-report/accounts-real/index.html`; screenshots at `e2e/test-results/accounts-real/`. Includes asset edit, liability edit and guided-liability forms at 390, 768, 1440 px in both themes. Screenshots and HTML report contain only synthetic data. No traces or videos with the real-backend suite. Save the report before running the original fixture E2E runner, which may clear its parent report directory. No manual account creation or repayment verification is required if the automated scenarios pass; human design review is optional. The original fixture-based E2E suite remains separate and is still used at milestone boundaries. This is a targeted suite, not a full accounting audit. Opening balance edits, liability direction changes and account ordering are still deliberately deferred.

## M1.4: account status and native ordering contract

Before adding order controls, run:

```powershell
node integration/harness.mjs status-order
```

The existing seeded disposable project on port 18080 is required. Reuse its PAT at the hidden prompt. No production build, browser, dependency installation, or database reset is required for this probe. The harness verifies Docker ownership, pinned version, identity, and the original financial fixture before the probe and again in a finally block afterward. It creates five uniquely named accounts (two assets, one expense, one revenue and one liability), tests archive/restore on each, and checks the unfiltered and native active-filtered paginated lists. It compares metadata and exact returned money values across status changes, logs any native order normalization, and probes three single-account order writes with fresh detail and list reads. It reports whether Firefly changes pre-existing accounts' order values as a side effect. Only newly created IDs are explicitly written; all created records stay in the disposable instance. A REVIEW result is contract evidence, not a reason to reseed. The probe does not establish the behavior of every account role, or prove transaction preservation for all archive/restore combinations. No application UI or proxy changes yet; the actual UI and browser verification follow the live contract result. No tokens, response bodies, or pre-existing account names are printed.

Mock-only check:

```powershell
node --test integration/status-order-contract.test.mjs
```

The real-account browser runner also now runs the full `npm run lint` before type checking. This ensures future account patches cannot pass the targeted verification while hiding an ESLint failure.

### Step 2 evidence-only audit

`node integration/harness.mjs audit-contract` uses the same disposable project and hidden token prompt. It writes synthetic records and saves observations in `integration/.local/audit-contract-<nonce>.md`. Do not pipe the command because the token prompt requires an interactive terminal. No production changes are included. See `STEP2-CONTRACT-NOTE.md`. `node --test integration/audit-contract.test.mjs` runs offline helper tests. The separate `node integration/proxy-surface-audit.mjs` requires root TypeScript installed and intentionally fails against the existing overbroad proxy; it is not the normal Vitest suite.
