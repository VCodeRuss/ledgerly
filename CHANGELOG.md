# Changelog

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
