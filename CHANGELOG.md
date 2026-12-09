# Changelog

## 1.4.1 — Cash accounts and multiple origins (candidate)

- Explicit Firefly III cash counterparty for income and expenses, including clone and mixed expense split; internal cash excluded from the account-based balance fallback; internal cash counterparties displayed as `(cash)` by API type.
- Comma-separated configured origins, per-origin cookie and CSRF protections, corrected redirects and container health checks.
- Contributions: Kevin (PR #1 and PR #2); maintainer safety corrections.
- No new dependency resolutions, backend migration, UI redesign or parity closure. Release-specific security, Docker and corresponding-source verification pending. See release notes for retained development evidence and limits.

## 1.4.0 — Architectural Vault

- Packaging: disable the unused Next.js image optimization endpoint and exclude Sharp/libvips native runtime packages; no new dependencies or accounting functionality. Retain upstream notices and per-image source indexes.


### Changed

- Architectural Vault visual identity with coordinated light and dark palettes, subtle surface separation and compact desktop density.
- Unified dashboard hierarchy for native-currency balances and existing cash-flow data, with clearer loading and unavailable states.
- Continuous Ledger transaction presentation and refined account register and detail layouts.
- Custom static Ledgerly brand mark, navigation and account glyphs, favicon, and Vault Entry connection screen.
- Existing authentication, financial calculations, API permissions and mutation safeguards retained; no new accounting features or dependencies.

### Verification and limitations

Firefly III 6.7.8 remains the tested backend baseline from v1.3.0; the supported REST contract and existing reconciliation restrictions are unchanged. Full Firefly III parity is not claimed. The separate development parity ledger retains 1,305 open obligations at RC.0b.4k; this UI-only release closes none of them. The isolated release candidate passed offline regression checks. Firefly III 6.7.8 remains the only tested backend baseline; the Tier 0 comparison against 6.7.15 was blocked by unavailable authoritative candidate schema. No re-pin or newer-version support claim. Final image and publication acceptance remain pending.

Retained UI-development production fixture Lighthouse medians (desktop/mobile, light then dark): dashboard 100/82 and 100/80; transactions 100/83 and 100/83; account detail 99/72 and 99/74; account register 100/95 and 100/91. Mobile repeats: dashboard 82/84 (light/dark), account detail light 70, account register dark 92. All 60 audits reported accessibility 100; 154 current targeted contrast measurements passed. These measurements are from the accepted combined development source, not a fresh run on the isolated release candidate. Mobile performance exceptions were accepted for release preparation; formal C5 comparability is not established and the 90+ performance target and optimization obligations remain open. Static glyphs ship; optional glyph motion is deferred.

The candidate passed combined unit evidence (582/582), eight synthetic browser scenarios, and offline build and static parity checks. Packaging notice corrections are prepared; final security, corresponding-source delivery, image verification and publication acceptance remain pending. See [release notes](RELEASE-NOTES.md) for evidence and limitations.

## 1.3.0 — Reconciliation update

### Added

- Statement reconciliation preview, balance comparison and history.
- Opt-in, explicitly confirmed flag-only Apply and recorded Undo for eligible PHP/USD single and split deposits, withdrawals and same-currency transfers.
- Minimal REST mutation payloads, independent readback, persistent signed operation evidence and recovery after interruption or restart.
- Cooperative cross-worker Ledgerly mutation locking, capacity checks and a separately retained signed checkpoint. Fresh review is required for an untouched remaining suffix.

### Verification and limitations

- Verified on unmodified Firefly III 6.7.8: 12 representative compatibility cases, minimum-payload round trips, production browser Apply/Undo after restart, and controlled lost-response recovery with competing workers.
- Reconciliation writes remain opt-in. Correction creation, arbitrary historical Undo and unsupported transaction shapes require native Firefly. Batch operations are non-atomic; external Firefly writers are outside Ledgerly's lock. No full parity or universal crash-durability claim.
- Release regression and dependency audit gates passed as reported by the maintainer. Synthetic Lighthouse medians: transactions 100/77 and account detail 99/66 (desktop/mobile); mobile variability accepted for this release, final 90+ goal retained.

## 1.2.0 — Transaction completeness update

### Added

- Transaction references and six additional accounting dates, with split-level metadata and explicit clearing for supported fields.
- Foreign-currency income and expenses with separate native and original amounts and post-save verification.
- Transaction relationship management and eligible same-currency goal-linked transfers.
- Advanced transaction filters, connection-specific browser-local presets and review-before-save cloning.
- Bulk operation previews, explicit confirmation, per-group outcomes and selected ordinary expense counterparty reassignment.

### Fixed and tightened

- Shared calendar-date handling, complete pagination where required, and preservation of untouched edit fields.
- Transaction collection handles journal-based totals and non-overlapping cross-page split fragments, with detail verification.
- Read-only handling for protected accounting entries, reconciled groups and goal-linked transfers.
- Distinguish native net worth from balances that include virtual adjustments.
- Request-body and query validation at the proxy; 80 reviewed browser operations, including the new transaction-link and goal-event routes.
- Reveal optional form sections containing validation errors and retain entered values.

### Verification and limitations

- Disposable Firefly III 6.7.8 probes verified the supported metadata, foreign amount, link, goal and selected-group expense update contracts. Search discovery found inclusive boundaries and ignored operators; the frontend uses controlled filters.
- Foreign-pair removal, saved foreign-currency replacement, link-note editing, goal reassignment and cross-currency liability movements remain restricted. Bulk operations are non-atomic. Full native UI parity, reconciliation and converted net worth are not claimed.
- See [release checklist](RELEASE-CHECKLIST.md) for final candidate, dependency and image verification.

## 1.1.0

### Added

- Expanded asset-account metadata: account roles, credit-card payment dates/types, bank identifiers, notes and virtual balance controls.
- Liability creation and metadata editing, signed balances and separate debt amounts, and guided same-currency borrowing, repayment, lending and receiving repayment.
- Expense/revenue account search and period-filtered activity; active/archived account filtering, archive/restore and native ordering for active assets and liabilities.
- Historical account balances by date, opening-balance explanations and period-filtered activity across account groups.

### Fixed and tightened

- Responsive budget month picker, with room for the full month/year on narrow screens.
- Replace the broad generated API permission fallback with 73 explicitly reviewed browser method/path operations (80 previously permitted documented operations removed in the reviewed matrix). Reject unsupported destructive routes, including account deletion; require numeric resource IDs except validated currency codes and the literal conversion-preference route. See [proxy allowlist](docs/PROXY-ALLOWLIST.md).
- Clarify that Dashboard income, spending and saved-this-period, and the income vs. expense report, use Firefly III classifications. Loan and debt principal movements may appear as income or spending. No reporting arithmetic changed.
- Clarify that fallback account balances include applicable virtual adjustments and may differ from Firefly III net worth.
- Retain the existing account-activity single-day workaround; the general Transactions From/To filter was verified without a production change.

### Verification

- Tested backend: Firefly III 6.7.8, using synthetic data in an isolated disposable instance. Maintainer-supplied output: lint, typecheck, unit tests and production build exit 0; 309/309 Vitest tests across 36 files; 18/18 fixture Chromium scenarios (including authenticated proxy denial with no mock upstream forwarding); 48/48 targeted regression tests. Maintainer-reported real Firefly account scenarios: 7/7 and runner completed cleanly, including its final read-back. Earlier direct read-back and fixture preservation output supplied; the final read-back lines were not separately supplied.
- Read-only Transactions date probe: 1/1, including a late-evening selected-day transaction and exclusion of adjacent days. Native historical balances verified at the tested +08:00 timezone and year boundary.
- Live liability contract: 25/27; the two opening-balance update requests returned HTTP 500, with no observed mutation in the later snapshots. Ordering contract: 17/19; Firefly normalized an out-of-range position and renumbered other accounts. Six subsequent controlled order/status changes preserved unrelated relative ordering.
- Release-candidate checks precede the metadata-only version bump. No new v1.1.0 registry image build, image vulnerability scan, cross-architecture install or Lighthouse run is claimed here.

### Known limitations and next steps

- Native Firefly income/spending classification includes principal movements; accounting-adjusted statements and native-UI comparison of liability movement types are deferred. Same-currency liability movements only; liability opening balance and direction are read-only after creation, and generic transaction editing of liability movements is restricted.
- Firefly can clear credit-card payment metadata on a role change and renumber other accounts when ordering/active status changes. Expense/revenue accounts have no native ordering.
- Virtual adjustments were included in tested current and dated account balances but excluded from tested native net worth. Converted-mode behavior (`pc_current_balance`) remains unverified; no combined converted net worth. The converted-mode contract probe is deferred.
- Equal start/end dates are rejected by account-specific transaction and bills endpoints. Account activity has a compatibility workaround; broader date handling and additional timezone coverage are deferred.
- Revision 2.2 specification amendments and the M2 contract probe (foreign amounts on withdrawals/deposits) are deferred until after release. No M2 or M5 feature work is included.

## 1.0.1

- Add a security reporting policy and issue templates with privacy guidance.
- Include project license, upstream attribution and installed npm license notices in the production image.
- Add release privacy and image review guidance.
- Use a Debian 13 runtime with available OS updates, no npm/Yarn in the runtime, and a host-aware container health check. Local hardened image build and non-root/demo-off checks passed.
- Add a tag-triggered GitHub Actions workflow for AMD64 and ARM64 container images.
- Simplify installation documentation with a version-pinned GHCR Compose example, demo screenshots and expandable production guidance. The registry build and image-only installation are separate release verification steps.

## 1.0.0 — initial source release

- Independent, responsive web frontend for an existing Firefly III installation.
- Light and dark themes; accounts, transactions, multi-currency transfers, budgets, subscriptions, goals, recurring schedules, rules and reports.
- Native-currency net worth; no combined converted net worth.
- Source-based Docker deployment and optional Data Importer link.
- AGPL-3.0-only licensing for original code. Firefly III 6.7.8 is the tested backend baseline.
- Owner-reported Chromium E2E results: 12/12 against synthetic fixtures. Simulated mobile Dashboard Lighthouse performance: 77 (below the target of 90).

See [release notes](RELEASE-NOTES.md) for more detail.
