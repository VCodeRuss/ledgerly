# PR.2 — Native cash counterparties

Contributor: Kevin, GitHub PR #2, original commit `ecddbd921cd7bf4d9e385a17ca816b2fce6c1b82`. Preserve this original contribution and authorship when integrating the release; the maintainer corrections are separate. No Git integration or release authorized by this delivery.

## Owner-accepted verification — 9 December 2026 (PR.2-C)

PR.2-R2 offline verification accepted; PR.2-V-R1 live verification accepted within documented scope. Tested application source digest `d3b38e91139bf017d704ff7394814bc4017a5384ea2b6727aeb16854a67fbad8` (465 files). Consolidation changes documentation only; tested application/test bytes unchanged. No Git integration, publication, or new live access authorized.

- Offline Windows: typecheck, lint, 61 unit files / 589 tests, production build all exit 0. 33 unchanged browser cases retained from PR.2-R1; corrected cash case passed in PR.2-R2 (34 combined, not a single 34-test run). Standalone and parity inventory exit 0; standalone report count parser returned zero, not a reliable test count. Earlier compiler and locator failures retained; corrections test-only.
- PR.1-R3: direct pinned Firefly III 6.7.8 native contract accepted, including automatic cash provisioning, empty/explicit creation, empty switching both types, explicit withdrawal switching, metadata-only edits and mixed expense split creation. Final synthetic wallet PHP 22.00. Explicit deposit-ID switching not tested; implementation uses empty name.
- PR.2-V-R1: isolated application built successfully; original containers recovered, 3 synthetic accounts, 4 groups / 5 journals, 7 updates, all 14 writes HTTP 200. Seven edits preserved journal IDs and unrelated recorded fields; mixed-split sibling retained. Expense/income switching both ways, expense clone and mixed expense split creation/edit verified. 12 balance observations exact; final cash-wallet asset PHP 11.00. Existing inventory 390 accounts, 168 groups, 201 journals retained per runner checks; final 393/172/206. Native PHP net worth 1560.00; distinct dated fallback PHP 51312.33 excludes internal cash. Relay recorded 403 read requests, 11 transaction writes, zero blocked requests, and one fallback injection.
- Limits: same-currency PHP; existing internal cash at application layer (first-use provisioning proven directly in PR.1 only); test relay suppressed rules/webhooks; conversion preference false, fallback triggered by test-only HTTP 503 on preference read, preference unchanged. No new foreign-amount or populated-association matrix, converted native net worth, full native UI equivalence, all account surfaces, bulk/recurring/liability workflows or explicit deposit-ID switching claim. No parity closure or broad evidence-level/status promotion. RC.0b.4k and 1,305 obligations remain.
- Author: Kevin; original PR #2 commit `ecddbd921cd7bf4d9e385a17ca816b2fce6c1b82` retained as original patch SHA256 `87d1f3dae0585e61d8622826f1d2f90e44dcef3d9a7730c05485298db3cf6111`. Preserve commit authorship in separately authorized integration; no merge yet.

### Retained sanitized report index

- `PR1-R1-report.json` — SHA256 `8d0c71ac92a2ac219638287395e6a89eae220782daa44e10f9149bb2b4203bbc`
- `PR1-R2-report.json` — SHA256 `7922e649ff077a3520ce65411b55681ffa445860b2c2315bfae04df6bc4633b6`
- `PR1-R3-report.json` — SHA256 `fc8f48d037135068df000689356037366002e94e554d97e5c1a9f9a6017052c4`
- `PR1-report.json` — SHA256 `b6afecc67d5cf8ee978ea5c4c71f6545df687c2369fb6b0a0895d8d9089beb88`
- `PR2-20261207143116128-c2d722-report.json` — SHA256 `3537a343318806a39ef332f07f72f35811b0bed4cad1448c541cb2cd0e7089bf`
- `PR2-R1-20261207144732092-d7499f-report.json` — SHA256 `79c31ad5e2173fe0065bf9165ee5b899d5712af183a86d3ca312bbf98934a2e9`
- `PR2-R2-20261207145858837-960416-report.json` — SHA256 `3c5dcd3a19d4ecc1b3aec14792f4b999fda64c924aa707eb2530b145604f0b7c`
- `PR2V-367d10c35319-report.json` — SHA256 `7c5a939f773993ff28c42e167bf2be6e7439be342edf2154dd1667eb350029c5`
- `PR2V-R1-f20d7d1a88a6-report.json` — SHA256 `4a2b95d6a4f65dc93e86f7f58d6c06fd55665c2ce30337aa2e948b6ae7f0d185`

Raw logs and attempt/reservation markers remain private on Windows. Historical stopped runs are not replay authorization.

## Historical implementation delivery (superseded by accepted checkpoint above)

## Verified backend contract and implementation

Owner accepted PR.1-R3 on pinned stock Firefly III 6.7.8. Sanitized report `PR1-R3-report.json`, SHA256 `fc8f48d037135068df000689356037366002e94e554d97e5c1a9f9a6017052c4`. Three synthetic accounts, five groups (six journals), eight PUTs, one automatic internal cash account, exact PHP 22.00 asset balance, existing account/group IDs retained. Empty-name and explicit-ID creation both directions; empty-name switching both directions, explicit-ID switching withdrawal, metadata-only edits and mixed expense split creation verified. Earlier stopped attempts retained. No manual cash provisioning.

Choose **Cash account (no payer/payee)** explicitly. Blank new or unselected names remain invalid; regular named peers and ordinary cash wallet assets remain distinct. Create and changed-peer update use the verified empty `source_name` (deposit) or `destination_name` (withdrawal) with the other side's numeric ID. No guessing cash ID, direct database access, or synthetic ordinary transaction workaround. Unchanged cash peer is omitted on metadata-only edit; existing journal identity and edit restrictions preserved. Clone clears associations as before. Independent saved-group readback checks journal membership, decimal amounts, dates, asset and intended counterparties; create response order is not assumed. On unconfirmed acceptance, warn and inspect existing transaction rather than duplicate it. Existing rule/webhook behavior unchanged; rules can affect saved fields and produce a warning.

Internal cash is identified by observed API type `cash` / `Cash account`, never its name. It is excluded from selectable asset accounts, normal editable account groups, bulk source eligibility and the distinct active-asset/liability fallback (not native net worth, which is still owned by Firefly). Ordinary `asset` with `cashWalletAsset` role remains eligible. The balance fallback classification corrects the previously included system counterparty; live report scope and other related account surfaces still require targeted review before release.

## Verification status at delivery

Code delivered, not accepted. Unit/fixture tests added for explicit cash intent, blank names, transfer rejection, preserved edit/clone, reordered split readbacks, account classification, narrow proxy shape, and recorded synthetic readback cases. Local standalone proxy and fixture tests, syntax and copy checks run; full application typecheck/lint/Vitest/build/browser suite pending Windows execution. No new live access authorized or performed. Live application verification remains open: mixed-split editing, clone/browser round trip, balance fallback, foreign amounts and broader metadata/association combinations, native UI equivalence and affected account surfaces. Explicit deposit-ID switching was not tested by PR.1; implementation deliberately uses empty names instead. No parity classification promotion, no closure obligations removed. Proxy PUT cannot infer stored transaction type from a structural body; Firefly validates stored type; existing client eligibility and fresh-read safeguards remain, not record-level authorization. No new route/method or change to reconciliation permissions. All existing 1,305 closure records retained, RC.0b.4k unchanged. UI and release-specific packaging remain preserved; integrate separately against published source only after acceptance.

## PR.4a-R2 — Release presentation reconciliation

Updated contributor head `1de362c8291c4dd373b0eb3ae114059f0c6097ce` (four commits), earlier original patch retained. The release retains explicit cash intent, native empty-name resolution and independent saved-group readback. Display-only `(cash)` label uses the existing API type classification in the transaction list, bulk preview, dashboard recent entries and subscription history; actual stored names, IDs and financial behavior are not changed. Additional unit and fixture browser assertions are pending isolated release regression. No additional live financial probe or parity closure.
