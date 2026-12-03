# M3 release candidate — scope review (not published)

**Current controlling status:** see final closure and release sequence below. The original read-only scope and restricted closure are historical and withdrawn.

Revision 3.5 / 2 December 2026 / Firefly III 6.7.8 REST v1. Current version remains 1.2.0. Proposed v1.3.0 is a read-only reconciliation preview and history update for normal installations, not a production reconciliation write release. Owner must approve the scope and separately authorize publication. No version bump, commit, tag, push or image publication in this increment.

## Proposed release notes

- Account statement preview: selected eligible asset accounts, explicit date range, native-currency statement closing balance, journal-level selection and exact difference calculation.
- Demand-loaded reconciliation history: verified current journal flags and identifiable native reconciliation corrections; unknown session, actor and reconciliation date stay unknown.
- Link to the native Firefly III reconciliation workflow for actual reconciliation. No synthetic income/expense substitutes for native corrections.
- Guarded apply and recorded undo demonstrated only on a named two-journal PHP disposable fixture, not available in ordinary production operation. Keep the existing environment, identity, record integrity and reservation gates and ordinary proxy input validation unchanged. No arbitrary undo, foreign/special/linked mutation, correction creation, general multi-group recovery or external concurrency guarantees.

## Evidence and open gates

| Gate | Status |
|---|---|
| M3.0 native and REST reference evidence | Accepted restricted Outcome B; see M3.0-FEASIBILITY.md |
| M3.1 preview, M3.2 apply | Accepted restricted scope; see RECONCILIATION.md and M3.2-C5.md |
| M3.3 history/recorded undo | Owner-reported offline pass and reviewed live a2294abd0fe6; selected journal false/true/false, sibling unchanged, captured balances and metadata preserved |
| M3.3 Lighthouse | 100/80/99/62 versus immutable 100/82/99/70. Account mobile reviewRequired=true; explicit temporary owner exception, repeat deferred. Final 90+ goal remains. |
| M3.4 dedicated regression | Owner-reported integration, parity and reconciliation E2E exit codes zero; no raw logs inspected or additional financial writes |
| Broader application E2E | Current-tree default suite pending; dedicated reconciliation config does not cover it |
| Proxy inventory | Current-tree runtime method/path audit pending |
| Dependency security | Fresh full and production npm audits pending; not OS/image scans |
| Source/release privacy, license, working tree | Pending review; do not stage raw evidence or private files |
| Image-only runtime smoke/security | Pending; no registry publication required for local candidate smoke |
| Release scope and publication | Separate owner gates, no production writes authorized |

## Ledger inventory (unchanged classification)

| Status | API operations | Capabilities |
|---|---:|---:|
| Implemented | 0 | 4 |
| Partially implemented | 44 | 25 |
| Planned | 44 | 4 |
| Verification required | 156 | 12 |
| Linked out | 0 | 0 |
| Impossible via API | 0 | 0 |
| Excluded | 0 | 0 |
| Total | 244 | 45 |

The reconciliation capability retains Verification required for unresolved contracts, with bounded owner-verified evidence. Native link-out is a real UI fallback, not a blanket ledger disposition. Native inventory incomplete; do not run the final full-parity gate as a milestone release assertion.

## Current increment verification

Apply this documentation-only patch; run `npm run check:parity`, `node integration/proxy-surface-audit.mjs`, `npm audit`, `npm audit --omit=dev`, and the unfiltered `npm run --prefix e2e test`. Preserve output privately; report exit codes, retrieve logs only on failure or specific request. The default isolated runner includes app checks and a synthetic backend, not live financial writes. Do not rerun M3.3b or Lighthouse. After broad verification, review actual Git working tree and public documentation, then prepare candidate version and image-only smoke under owner-approved scope. Preserve the current released quick start and historical release notes until candidate version is explicitly approved. No dependency update or security finding suppression authorized.

## Subsequent owner decision — Option B

The owner elected to extend M3 before v1.3.0. The original proposal above is retained as a historical fallback, not the current release plan. See [M3.5 production reconciliation extension](M3.5-PRODUCTION-RECONCILIATION.md). Production writes remain disabled pending the new eligibility gates. No release authorization or version bump.


## Owner-approved final scope — 3 December 2026

The previous Option B extension is closed within the owner-approved restricted scope. Proposed v1.3.0 ships statement preview, read-only history and native reconciliation link-out. Normal production reconciliation Apply/Undo remains disabled. The expanded engine and disposable-only proof are retained as development evidence, not public write support. Do not claim full M3.5 write acceptance or full Firefly parity. Current version is 1.2.0 until candidate preparation is separately authorized.

| Evidence | SHA-256 of supplied sanitized report | Checkpoint |
|---|---|---|
| `M3.5d-apply-undo.json` | `9452701c5e3ca00cb51eb13d01090db64801a9ee42ae09f9f0eea3c5298e57aa` | complete |
| `M3.5d-compatibility-apply-undo.json` | `063c82b02d1e076da40f2679e2aff9c455e0cd3a459d34bef33b01bc9264c1a9` | blocked-PHP-deposit-split:apply-returned |
| `M3.5d-compatibility-failure-diagnostic.json` | `c53e2b3ed241d8706382ff189963fbf4525794a5a46562878c965cf1b651bda1` | complete |
| `M3.5d-compatibility-remaining.json` | `c7614de1c68ec996f10794f5d6e002459a61a04af51a9d1189fb9a3b2b4b3126` | complete |
| `M3.5d-compatibility-mixed-usd.json` | `c0031786e2bf8498433546ac46bfdb19b82e52420a9e7c389608b68e49e4a55e` | complete |
| `M3.5d-compatibility-mixed-php-fixture-apply-undo.json` | `6156ad0b09805f527a253f382135b3e94e97c5a7558a1df1668a9ff193c00f19` | complete |
| `M3.5d-browser-readonly.json` | `3c708b80da8f5b37c1a1ea673874c8afe24dbaf9e0368b1ec421dfb48b4cdd37` | complete |

Prior approved M3.0–M3.4 evidence remains in the existing records. The initial compatibility attempt is a preserved failure, not a passing report; group 318 is reserved-unchanged. Its replacement group 329 passed the PHP mixed-flag shape. All twelve matrix shapes passed on PHP/USD; actual browser read-only workflow passed aggregate assertions. Windows checks from prior increments are owner-reported by continuation; private stores and full raw logs were not independently inspected. Synthetic subprocess interruption is not live HTTP interruption or power-loss proof.

### Final-tree release gates (existing requirements, no new test scope)

1. Run current-tree offline Node script/integration tests, ordinary `npm run check:parity` (not `--final`), proxy-surface audit, full and production-only npm audits, and default isolated application E2E (`npm run --prefix e2e test`, no filters). The latter includes typecheck, lint, Vitest and build; no real backend mutations. Keep logs outside the retained integration evidence directory. Stop on a failed gate and investigate only the affected check. Do not repeat completed M3 live compatibility, diagnostic, browser-boundary or C5 probes solely for paperwork.
2. Review exact local Git changes and privacy/secret scan, license/notice evidence and published README synchronization. Preserve the existing remote README media and demo link; no unreviewed replacement. Retain the M3.3 temporary account-mobile C5 exception (62 vs immutable 70; 100/80/99/62 final measured route/device scores), not a performance pass; final 90+ goal remains. Do not change baseline.
3. Prepare approved release candidate metadata and image; verify existing local image-only runtime/security/smoke gate and applicable licensing. Separate publication approval before commit/tag/push/release, with platform/image verification per existing checklist. Do not modify personal instance or real financial data.

Authoring of this documentation-only closure: seven supplied report hashes computed and outcome assertions checked; current source inspected for disabled batch gate and disposable-only flag route. Local proxy audit 244 schema cases / 80 allowed / 0 unexpected or missing, 1225 method matrix cases / 0 extra mismatches, parity core 14/14, user-copy check passed. Full current-tree Node suite, dependency-backed parity check, dependency audits, default isolated Playwright/application suite, final Git/privacy/licensing review and image-only checks are pending owner execution. No live requests were sent.


## Controlling owner decision — restricted closure withdrawn

The owner withdrew the restricted release approval on 3 December 2026. The preceding restricted-scope record is historical, not current authorization. M3 remains open for production flag-only Apply and recorded Undo on stock Firefly III within verified REST scope; the release is on hold. Existing final-tree gates are retained but are not a direction to prepare or publish now. See the latest native-equivalent assessment in `M3.5-PRODUCTION-RECONCILIATION.md`. External concurrency gate interpretation awaits explicit owner approval; no safeguards, permissions, parity status, version, evidence or performance baseline changed.


## Current release checkpoint — enabled browser acceptance, M3 remains open

The owner subsequently approved bounded native-equivalent REST safety; independent external-writer exclusion is not a release prerequisite. Intended v1.3.0 remains production flag-only Apply and recorded Undo on stock Firefly III in verified scope, with opt-in configuration, preview/history and native link-out for unsupported corrections. The earlier restricted closure and release notes above are historical. Production browser Apply and recorded Undo passed on disposable groups 315/316 (four HTTP 200, verified restart, original flags and evidence retained; SHA-256 `1c49b7b546b3f6baf4a9e91ad7a32ba5eeeef574d76de56ef07d7c90398cb23b`). See final acceptance review in M3.5-PRODUCTION-RECONCILIATION.md for outstanding live multi-group fault/worker contention evidence and proposed bounded native-comparison decision. Do not infer their acceptance from successful round trips. Existing release gates remain mandatory; scope decision, final-tree regression, affected performance, security, privacy, licensing, image-only smoke and publication authorization remain outstanding. No candidate version bump or release approval.

Owner decision (2026-12-03): accept existing native reference plus REST compatibility evidence for the verified flag-only scope. Remaining planned live M3 safety acceptance is one consolidated fresh-disposable multi-group response-loss and separate production-service-worker contention scenario, with separately authorized fixture creation and exact first-group PUT. See M3.5 production working document. No repeat of completed native/REST matrix or browser round trip; retain prior evidence. Preparation is not live approval, M3 closure, personal enablement or publication approval.


## Current controlling release scope — M3 bounded functional acceptance closed

3 December 2026: final live safety report accepted, SHA-256 `9f4cf66ad5c6a7139e08ddef208459d80fc072ba0163d0deaec2f37845895b7c`. See the final closure/evidence index in `M3.5-PRODUCTION-RECONCILIATION.md`. Intended v1.3.0 includes opt-in authenticated production flag-only Apply and recorded Undo, persistent recovery/history, statement preview and native link-out for unsupported corrections, on stock Firefly III 6.7.8. Default disabled until configured; personal activation not authorized. Reconciliation capability now Partially implemented (owner-verified bounded reports); transaction PUT remains Partially implemented, with dedicated reconciliation route evidence added and ordinary proxy policy unchanged. No full parity claim. M3.5e and publication gates remain open.

### Existing release gates, next in order

1. Current-tree Node script and integration suites, ordinary parity inventory check (not --final), proxy audit, full/production-only npm audits, unfiltered isolated application E2E. Preserve logs outside protected evidence; investigate failed gates only. No live financial acceptance reruns. Full E2E includes app typecheck, lint, Vitest and build. Use existing locked dependencies; no unsolicited dependency changes or audit suppression.
2. Affected-route comparable production C5 review (not a repeat of historical probes): immutable transaction desktop/mobile 100/82 and account 99/70; previous M3.3 100/80/99/62 with explicitly temporary account-mobile exception. Resolve sustained material regression with owner; 90+ final target unchanged. Review current Git changes, privacy/secret scan, licenses and actual remote README/media preservation before candidate preparation.
3. Separately approve candidate version, changelog and README; image-only runtime/security checks including opt-in storage/checkpoint configuration as applicable. Existing distribution gates and explicit owner publication approval remain mandatory. Do not commit, tag, push, publish, change personal instance or activate production writes by virtue of this record.

No new runtime change, new tests, financial requests or publication in closure. The final-tree gates are pending, not passed by earlier targeted checks.

### Release regression reported complete; affected-route C5 checkpoint

Owner-reported (by gate exit codes and continuation, not independent raw-log review): all seven release regression gates now pass after two test-only corrections. The original Scripts log showed 228/229; its obsolete single PUT call-site assertion was replaced with separate gated Apply/Undo assertions. The initial E2E log showed 581/582 Vitest tests and 33/33 Playwright tests; the isolated staging allowlist omitted the signed-store provisioning script, now copied. Final E2E rerun is owner-reported successful. No runtime or financial safety change in either correction. Seven nonfatal filesystem-tracing build warnings remain for image verification; do not treat build success as image verification.

Run `node --test e2e/c5-baseline.test.mjs` and `npm run --prefix e2e c5:baseline -- --compare-release`, with `LEDGERLY_C5_CONTEXT` matching original recorded actual conditions. The new mode uses the same release fixtures, dependency locks, Lighthouse settings, browser, preflight, two routes and three runs per device; strips reconciliation and batch activation environment variables; uses an isolated DEMO production build and upstream blocker. No real backend mutation. Exclusive evidence directory `integration/.local/c5-M3-release-comparison/`. Do not overwrite existing reports or rerun failures without review. Preserve raw JSON and logs locally; upload JSON-only ZIP of this new directory. Pin the 255-file normalized candidate source snapshot, immutable original C5 and corrected reference, all 15 reviewed M3.3 files and the accepted final safety report. Compare medians against immutable C5 (100/82/99/70) and previous M3.3 (100/80/99/62); review score, LCP, TBT, CLS, accessibility, script transfer and variability. No historical audits repeated. Account mobile exception was temporary; no automatic acceptance or baseline replacement. Final 90+ goal remains. Closed-panel initial load only; no claim of live backend or opened reconciliation responsiveness.

Authoring: 38/38 local runner tests passed; captured exact current source digest matched; all uploaded M3.3 JSON raw reports validated against retained metadata and hashes; final live safety report matched pinned digest and assertions. Full historical metadata comparison, actual isolated Windows build and 12 Lighthouse measurements not run locally. No runtime edits, version bump, publication, dependency changes or new financial requests. Git/privacy/license/README review and image-only gates follow performance review.

### Final C5 acceptance and source-release review

Owner decision (3 December 2026): accept the current C5 measurements for v1.3.0 with the documented mobile variability exception; retain the final 90+ performance goal. No additional M3 work or repetition of completed tests is authorized solely for these results. Archive `M3-release-C5-evidence.zip` SHA-256 `1b7f0cccee1d0fc1e755969a9102fafc2f89fe3f9004ae49311dcd7f4a48fa56`; keep the raw archive and reports private. Candidate normalized source digest `cebccd8671a856a6a6b3497be674141891058238b864f10197314b15ce17142b`. All twelve measurements completed, zero unexpected upstream requests. Immutable C5 / previous M3.3 / current medians: transaction desktop 100/100/100, transaction mobile 82/80/77, account desktop 99/99/99, account mobile 70/62/66. Cumulative deltas 0/-5/0/-4; all within the existing five-point budget. Current mobile series 87/77/77 and 76/64/66 are noisy; reviewRequired remains true in the original report and is resolved by explicit owner acceptance, not by changing that report, its reference or the final target. Accessibility 96–100; initial-load, closed-panel synthetic production benchmark only. All seven regression/security gates previously reported passing by the owner. No repeated financial tests.

Source review before candidate version preparation: local reconstructed tree privacy aid `node scripts/review-release-privacy.mjs .` scanned 459 files, flagged two generic Windows project-path references (`integration/README.md` and `scripts/reconciliation-execution.test.mjs`), zero unreadable/oversized files. This is not a secret scanner, Git history scan or review of the exact owner tree. The reconstructed root lockfile has 767 dependency entries, each with declared license metadata; all versions and declared licenses match the retained CSV inventory. First-party AGPL-3.0-only license, attribution, upstream schema provenance and third-party notice files retained. Exact installed/bundled dependency and OS notices, corresponding-source obligations and image content remain part of the existing image verification gate. No legal clearance is claimed.

The current public README was checked on GitHub; it contains the owner-added Product Demo section for the actual v1.2.0 Playwright video (including thumbnail and both video links), Firefly III Docs badge, license badge, four screenshot links and existing project/navigation links. The reconstructed README lacks the Product Demo section. Do not replace the owner's README with this older copy. Fetch the current origin/main and review local README differences before making strictly release-related edits. Preserve remote and local owner additions, screenshots, badges, links and video version label; update only the installation image pin, feature/verification/limitation descriptions and necessary opt-in reconciliation documentation. Do not automatically overwrite or merge unrelated owner changes.

Next existing gate: owner review of intended public working tree and history using the existing privacy aid and Gitleaks; exclude all ignored private evidence, env, backups, build output and raw reports from the candidate copy. Keep scanner findings private. Actual owner tree/history scan and README diff pending. Then separately prepare release metadata, review final candidate and verify the local image before any publication approval. The version stays 1.2.0 in this documentation-only increment. No README replacement, runtime edits, Git commit, tag, push, publication or personal activation.

### Release metadata preparation — 1.3.0

Owner screenshot confirms non-shallow Git history and Gitleaks history exit 0. Uploaded release-tree inventory shows HEAD zero ahead/one behind origin/main; the only remote commit changes README.md (owner-added v1.2.0 demo). Reconstructed remote README blob `94c41f28ea91ccb470e2799c9876b131b175dddf` matches reported diff prefix and is required as a local precondition before applying the metadata patch. Preserve all existing media, badges and links. Explicit staging allowlist excludes 31 historical root task README files and three local portfolio recording helpers (retain all locally). Version metadata only changes root package/lock version to 1.3.0; dependency resolutions and license inventory unchanged. No financial/runtime implementation edits. Exact staged-source privacy scan and image-only verification pending; no commit, tag, push or personal activation authorized by this record.
