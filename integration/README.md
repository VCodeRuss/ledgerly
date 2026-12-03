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

## M3.0 stage 1 — automated native reconciliation reference

Use the existing seeded disposable harness. Install the locked Playwright dependencies/browser once if missing (`npm ci --prefix e2e`, `npm run --prefix e2e install:browser`). No Ledgerly build is needed.

```powershell
node --test integration/reconciliation-contract.test.mjs integration/reconciliation-browser.test.mjs
node integration/harness.mjs reconciliation-native
```

Start the owned disposable project with `up` first if stopped; do not reset it. The command verifies Docker ownership, pinned image/loopback, exact synthetic user and original M0.3 fixture. Enter the disposable PAT and disposable login password **only at the local hidden prompts**. Do not share credentials. Playwright uses a fresh headless Chromium context, no stored browser profile or traces. Browser installation and login are checked before fixture writes.

The fixture setup still creates two uniquely named zero-opening PHP assets, one revenue account and a PHP 100 deposit into each asset (rules/webhooks off, duplicate hash guard on). Playwright uses the v6.7.8 native reconciliation page for 1–30 June 2025, validates the account name, opening/calculated balance and exact journal identity, enters PHP 110 as the statement balance, selects the sole deposit and validates the native correction confirmation. It checks the actual native form and permits one matching UI submission only. No direct private endpoint calls; the native UI itself sends its normal form. No ordinary adjustment fallback. Same-origin browser routing, original Docker/API identity guards and independent REST read-back remain in place. Browser request filtering is a defense in depth, not a general network sandbox. No production allowlist change.

Output: `integration/.local/reconciliation-native-<nonce>.md` and `integration/.local/reconciliation-native-<nonce>-screenshots/`. Share only that report and its synthetic screenshots, never `.local/run.json`. A REVIEW/INCOMPLETE result stops the branch; no automatic retry, reset or cleanup of synthetic records. Even an uncertain browser submission is followed by REST read-back and final original-fixture verification. Native UI automation remains unverified against live Firefly until the owner runs it. No reconciliation REST PUT/POST/DELETE, duplicate/concurrency or undo contract has been run.

## M3.0 stage 2 — read-only correction discovery

The owner-observed automated run `613f1f231c` stored native reconciliation: PHP 100 -> 110, original deposit marked reconciled, comparison account unchanged, but the default transaction listing did not expose a new group. Do not reset or repeat the native write. This follow-up is deliberately bound to that exact synthetic run (asset IDs 374/375; deposit group IDs 290/291; journal IDs 301/302). A different or missing fixture stops the probe.

```powershell
node integration/harness.mjs reconciliation-discovery
```

Use the same running disposable project and its PAT at the hidden local prompt. No browser password or Playwright run is needed. All API requests in this branch, including identity and baseline checks, are GET only. The probe checks the recorded deposit identities, amounts, flags, and dated balances before/after, queries supported account/global/currency transaction lists with explicit filters and bounded pagination, and reads candidate group/journal/party details from returned IDs. Query rejections or incomplete pages are not interpreted as empty lists. A native correction's own flag is an observation, not a predetermined value. Ordinary deposit/withdrawal visibility and the post-action PHP basic summary are diagnostic only; no pre-action summary exists for a causal reporting comparison. No production changes or write authorization. Upload only the generated `integration/.local/reconciliation-discovery-<nonce>.md`. REVIEW is an unresolved observation, not an instruction to retry.

## M3.0 stage 3 — recorded twin REST flag set/unset

```powershell
node --test integration/reconciliation-flags.test.mjs
node integration/harness.mjs reconciliation-flags
```

Run only on the existing owned `ledgerly-parity-test-b72db7be9a051345` instance, with the disposable PAT entered at the hidden prompt. This intentionally single-use command does not create or reseed a project. Close other writers (including other harness processes); no browser login is needed. It checks original M0.3, the recorded native deposit/correction and untouched twin, complete account/global group lists, journal detail, links, goal events and dated balances before attempting the twin's flag PUT. It resends complete membership, title, order and unchanged core fields with rules/webhooks disabled. Independent fresh reads must match before both writes; response and read-back must match the expected flag-only change before proceeding. Only `transactions/291` / journal `302` may be written, true then false. Any ambiguity stops without retry or automatic reversal. An exclusive attempt marker `integration/.local/reconciliation-flags-613f1f231c.attempt` prevents another run after submission begins; do not delete it or rerun after a failed/uncertain result. The marker is not server-side idempotency. Report only the printed `integration/.local/reconciliation-flags-613f1f231c.md` path/file (never the entire `.local` directory). PASS requires `FLAG RESULT` with two attempts, restored true, incomplete 0, final original fixture PASS, and process exit 0. No production permissions, corrections, split writes or release work. See `docs/RECONCILIATION.md`.

## M3.0 stage 3a — interrupted flag diagnostic (GET only)

The owner report `reconciliation-flags-613f1f231c.md` records a single successful HTTP 200 set response, with flag true and group title changing from null to empty string in the returned representation. The strict probe stopped before unset; independent read-back was incomplete. Original M0.3 passed. Do not rerun the original probe or remove its marker. This command requires the exact reviewed original report (SHA-256, allowing CRLF/LF differences), matching attempt marker and original disposable project. It leaves both files unchanged.

```powershell
node --test integration/reconciliation-flag-recovery.test.mjs
node integration/harness.mjs reconciliation-flag-recovery
```

Run with no other writers and the existing disposable PAT at the hidden prompt; do not redirect the interactive command. The new branch uses GET-only clients, verifies ownership/identity and original fixture before and after, compares recorded group/journal projections, raw title presence, current full group/journal agreement, dated balances, account list membership, global list count and recorded group visibility, links and goal events. A null/empty twin title is classified, not treated as exact preservation. No change to the original strict comparison or write transport. No DB inspection; no full original pre-write attributes or global list content retained in the first report. Counts alone cannot prove unrelated data preservation. Output is a concise summary; detailed sanitized observations and fixture checks are written to `integration/.local/reconciliation-flag-recovery-613f1f231c.md` (exclusive creation; do not overwrite). A complete diagnostic still requires review; exit 0 is not flag round-trip success or authorization to unset. If preflight fails before report creation, share only the short terminal error. Never share the attempt marker, private state or credentials.

## M3.0 stage 3b — controlled REST unset (single attempt)

Stage 3a owner report `reconciliation-flag-recovery-613f1f231c.md` confirms the persisted REST representation of group 291 / journal 302 is reconciled true with an empty title. All recorded other fields, eight dated balances, associations, reference and fixture checks passed; global count 250 groups / 261 journals; zero writes. The original raw title null was not preserved. Neither report establishes unrecorded historical preservation.

```powershell
node --test integration/reconciliation-flag-unset.test.mjs *> integration\.local\M3.0-flag-unset-tests.log
npm run check:parity *> integration\.local\M3.0-flag-unset-parity.log
node integration/harness.mjs reconciliation-flag-unset
```

Only run the final interactive command after both offline checks succeed, with no other writers. Both reviewed reports and the original attempt marker must remain in place. SHA-256 gates bind the reports to the reviewed evidence (CRLF normalized). Fresh identity and fixture checks, exact recorded synthetic group fields (twin must start with explicit empty title and true flag), complete paginated lists, group/journal agreement, account identity and dated balances, and empty associations precede the single write. A fresh twin group/journal read and exclusive separate unset marker are required. PUT only group 291 / journal 302, empty title, false flag, rules/webhooks false and unchanged core payload. No retries or compensating writes. Independent GET read-back attempted even on response failure. Only explicit null/empty title forms are allowed for this one untitled journal; record raw title and exact equality to the immediate baseline. No global normalization. Full returned reference attributes (excluding target group updated_at for comparisons), and per-group canonical hashes for all listed groups, membership and association evidence are retained. Unexpected shape/identity or incomplete reads stop the probe; a partial snapshot may result. Do not delete either marker. Report `integration/.local/reconciliation-flag-unset-613f1f231c.md` is exclusive and sanitized; concise terminal summary, no redirection of interactive command. `UNSET RESULT` must report one attempt, HTTP 200, flag false, matching response/read-back, preservation checks, both fixtures and prior evidence retained, complete true and exit zero. Even then owner review is required. No general reconciliation undo, correction, concurrency or production approval.

### M3.0 stage 3c — GET-only flag closure control

After installing the incremental patch, run the new offline tests and parity check, with full logs retained in `integration/.local/`:

```powershell
node --test integration/reconciliation-flag-closure.test.mjs *> integration\.local\M3.0-flag-closure-tests.log
npm run check:parity *> integration\.local\M3.0-flag-closure-parity.log
node integration/harness.mjs reconciliation-flag-closure
```

Run the interactive command only after both offline checks pass. The reviewed original flag, recovery and unset reports plus both attempt markers must remain intact. The exact recorded project, loopback backend, pinned version and synthetic identity are required; no competing writers. The command performs GET-only controls, comparing two undated account samples and fixed dated controls, and verifying original fixture and reference groups. It does not rerun any flag write or clear markers. Full sanitized evidence in exclusive `integration/.local/reconciliation-flag-closure-613f1f231c.md`; concise console summary. Do not redirect the hidden token prompt. `CLOSURE RESULT` must have complete true, incomplete 0, writes 0, flag false, timestampControls 2, datedControls 2, fixtureBefore/After and priorRetained true. A failure stops for review; do not overwrite the report. Passing controls are subject to review and do not establish general flag preservation or correction/undo parity. See `docs/RECONCILIATION.md`.

### M3.0 Stage 4 — native exact balance (PHP 100 -> PHP 100)

After reviewed stage 3c, run `node --test integration/reconciliation-contract.test.mjs integration/reconciliation-browser.test.mjs` and `npm run check:parity`. Then run **once** `node integration/harness.mjs reconciliation-native-exact` in the interactive Windows shell. Hidden disposable PAT and native login password prompts; no credentials on command line. Requires the original disposable project and prior evidence. Full sanitized report `integration/.local/reconciliation-native-exact.md` is retained, terminal summary concise. Screenshot directory is `reconciliation-native-exact-<nonce>-screenshots` under `.local`; no screenshot upload required on successful run. Do not remove report or retry after failure. Expected one native UI submission, flag true, no correction, twin unchanged, fixture preserved; incomplete evidence requires review. Ordinary fixture creates only via REST. No production reconciliation permission changes.

### M3.0 Stage 4b — native excess (PHP 100 -> PHP 90)

Stage 4a owner live report `reconciliation-native-exact.md` (nonce `b54b2c0d27`) passed: one native confirmation, flag true, zero corrections, twin and original fixture preserved. Offline/parity passes owner-reported; retain local logs. Run the modified contract and browser test modules and parity check, then **once** `node integration/harness.mjs reconciliation-native-excess`. Requires the reviewed exact report plus previous flag evidence, original disposable project, hidden PAT and native password prompts. Fresh nonce and assets; expected signed difference in native form +10 (ledger minus statement), create selection, one native confirmation. Ordinary REST fixture POSTs only. Report `integration/.local/reconciliation-native-excess.md`; screenshots remain local. Preserve logs; upload only the live report on success, additional logs on failure. No retry or removal of existing reports after incomplete result.

### M3.0 Stage 4c — native split (PHP 100 -> PHP 100)

Stage 4b owner live report `reconciliation-native-excess.md` (successful nonce `06f6280022`, uploaded as `M3.0-excess-retry.md`) passed. Retain both the interrupted and successful reports. Run `node --test integration/reconciliation-native-split.test.mjs` and `npm run check:parity`, retain complete logs under `.local`; then **once** `node integration/harness.mjs reconciliation-native-split` interactively with disposable PAT and native password. Same original project and reviewed earlier evidence required. Named PHP transfer groups contain a 100 journal to the selected asset and a 40 sibling to a different synthetic asset; twin uses independent destinations and the same synthetic source. Five fresh assets, two ordinary split group creates, no REST reconciliation writes. Existing native exact one-journal/no-correction form guard must pass without alteration. Verify full group attributes, each journal's detail projection, dated balances, empty links/events, paginated filtered surfaces and original reference groups/fixture. Report `integration/.local/reconciliation-native-split.md`; upload live report on success, offline logs only on failure. Do not repeat after incomplete evidence or remove report without review. Screenshots retained locally.

#### Stage 4c correction (one authorized new attempt)

Keep `reconciliation-native-split.md` unchanged: reviewed HTTP 422 setup failure, nonce d0fb85015d. Do not rename or delete its five created accounts. Install the correction patch, run `node --test integration/reconciliation-native-split.test.mjs integration/reconciliation-browser.test.mjs integration/reconciliation-contract.test.mjs` and `npm run check:parity` (full logs saved locally). Then run **once** `node integration/harness.mjs reconciliation-native-split`. New exclusive report `integration/.local/reconciliation-native-split-corrected.md`; earlier failed report digest checked. Three new assets, two 60/40 split transfer groups with identical parties per group, selected 60 journal only, sibling unchecked, statement 100, selected difference -40 and native no-correction radio. Both actual balances stay 100; no claim of full statement clearance. Upload only new live report if offline checks pass. No retry on incomplete result.

### M3.0 Stage 4d — native non-primary USD

Retain corrected split report `reconciliation-native-split-corrected.md` (reviewed nonce 49f199871d) and all earlier reports. Run `node --test integration/reconciliation-contract.test.mjs integration/reconciliation-browser.test.mjs integration/reconciliation-native-split.test.mjs` and `npm run check:parity`, save logs locally. Then once `node integration/harness.mjs reconciliation-native-usd` with disposable PAT and password. Expected USD 20 -> 22, primary preference must not be USD, no preference writes. One native correction USD 2 from actual reconciliation account to asset, original journal flag true, twin unchanged. Report `integration/.local/reconciliation-native-usd.md`; upload live report only on successful offline checks, logs on failure. Stop on incomplete result; no retries, reseed or report removal.

### M3.0 Stage 5a — single positive REST correction candidate

Only on the original disposable 6.7.8 seeded instance, after reviewing all previous native and flag evidence. Run `node --test integration/reconciliation-rest-correction.test.mjs`, `npm run check:parity`, then once `node integration/harness.mjs reconciliation-rest-correction`. Hidden disposable API token only, no browser/password. Fresh ordinary PHP 100 deposit and twin; one correction POST (PHP 10, destination ID only, source resolved by Firefly). Both original deposits stay unreconciled. Review `integration/.local/reconciliation-rest-correction-positive.md`; retain `reconciliation-rest-correction-positive.attempt` and every previous report. Stop on any outcome for owner review; never delete markers or retry uncertain writes. A confirmed rejection is a valid feasibility observation, not a successful correction. See docs/RECONCILIATION.md for limitations.

### M3.0 Stage 5d — one negative REST correction candidate

Stage 5a returned HTTP 500 with identical captured before/after state; Stage 5b/c inspected the backend exception and installed validators. Keep `reconciliation-rest-correction-positive.md`, its `.attempt` marker, `M3.0-rest-error-diagnosis.log` and `M3.0-rest-validator-source.txt` under `.local` unchanged. No positive retry or explicit two-sided request. Run `node --test integration/reconciliation-rest-correction.test.mjs` (27 tests), `npm run check:parity`, then once `node integration/harness.mjs reconciliation-rest-correction-negative` with disposable PAT only. Fresh target and twin 100 PHP; one reconciliation POST with amount 10, source asset ID only, destination omitted. Expected native orientation and balance 90 at cutoff/next day, twin 100, original flags false. See docs/RECONCILIATION.md. Retrieve `integration/.local/reconciliation-rest-correction-negative.md`; retain its attempt marker. Stop for review on every result, including failure. Upload live report if offline checks passed, otherwise upload failing offline log. No release or production changes.

### M3.0 Stage 6 — guarded REST split flag round trip

Both correction branches closed; retain all prior reports/markers and diagnostics including `reconciliation-rest-correction-negative.md`, its `.attempt`, and `M3.0-rest-negative-diagnosis.txt`. The historical native split target is untouched. Run `node --test integration/reconciliation-native-split.test.mjs` (29 tests) and `npm run check:parity`. Once both pass, run once `node integration/harness.mjs reconciliation-rest-split` with disposable PAT only. Fresh shared-party PHP 60/40 target and twin, complete-membership set then unset; unset only after exact independent set verification. No browser/password. Report `integration/.local/reconciliation-rest-split.md`, markers `reconciliation-rest-split-set.attempt` and `reconciliation-rest-split-unset.attempt`. Stop on rejection, uncertain response, stale state or mismatch; never rerun or delete markers. Upload only live report on passing offline checks; otherwise upload failing log. See `docs/RECONCILIATION.md` for boundaries.

### M3.0 Stage 7 — probe-local flag duplicate/stale guard

Retain all earlier evidence, including `reconciliation-rest-split.md` and its two attempt markers. Run `node --test integration/reconciliation-native-split.test.mjs` (33 tests) and `npm run check:parity`. If both pass, run once `node integration/harness.mjs reconciliation-flag-safety` with the disposable PAT. Exclusive `reconciliation-flag-safety.md` and set/unset attempt markers; five ordinary fresh split fixture POSTs and at most two flag PUTs. Two overlapping same-process submissions share one in-flight gate; only one reaches the transport. After independent set verification, check old duplicate and old conflicting preview (both stale), fresh already-satisfied preview (no write), then a freshly confirmed unset. The gate compares full target detail including updated_at, while preservation comparison excludes target updated_at only. No blind retries, backend duplicate PUT replay, correction POST, or competing external writer. The overlap test is client-local, not a server concurrency/atomicity guarantee. Separate uncertain/partial-write recovery remains open. Preserve reports/markers; stop on incomplete result.

### M3.0 Stage 8 — controlled flag interruption recovery

Retain Stage 7 report `reconciliation-flag-safety.md` and its two attempt markers, plus all prior evidence. Run `node --test integration/reconciliation-native-split.test.mjs` (43 tests) and `npm run check:parity`. Only if both pass run once `node integration/harness.mjs reconciliation-flag-interruption` using the disposable PAT. Exclusive `reconciliation-flag-interruption.md` and distinct `reconciliation-flag-interruption-set.attempt` / `reconciliation-flag-interruption-unset.attempt` markers. Five ordinary synthetic setup POSTs, maximum two flag PUTs. Deliberately discard the successful first response before the comparison layer; the injector logs only the transport status, not the response body. Bounded independent reads must exactly establish the intended state before recording set applied-confirmed. Simulate interruption before planned undo submission; record undo not-submitted, verify complete fresh snapshot, then allow the planned fresh guarded unset, not a repeat of the first write. Compare final normalized snapshot to baseline. Real transport failure, rejection, incomplete read or stale resume stops without automatic retry. No actual process crash, connection fault, multi-group batch, backend atomicity or production authorization established. Keep all reports/markers, including incomplete ones.
