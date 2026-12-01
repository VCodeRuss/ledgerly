# M2.1 — Foreign amount contract discovery

Status: restricted implementation delivered; disposable contract observations reviewed; application acceptance pending. Revision 3.1 requires C3 verification before enabling new financial writes.

## Pre-M2.1 baseline and schema

- `lib/firefly/transaction-editor-model.ts` derives the native currency from the asset account. It derives transfer foreign currency from the destination account, and retains an existing withdrawal/deposit foreign currency on edit. No foreign currency selector exists for new ordinary income/expenses.
- `components/features/transactions/transaction-editor-dialog.tsx` shows a foreign amount for cross-currency transfers or an existing foreign-currency entry. Existing transfer precision and pair restrictions are not changed.
- `lib/firefly/liability-movement.ts` deliberately limits guided liability movements to equal native currency and precision.
- The vendored 6.7.8 OpenAPI TransactionSplit, TransactionSplitStore and TransactionSplitUpdate describe `amount`, `currency_code`, nullable `foreign_amount` and nullable `foreign_currency_code` (or ID). Store documentation warns that the source/destination account may override the requested native currency. A documented nullable field does not prove that clearing succeeds.
- Primary-currency values (`pc_amount`, `pc_foreign_amount`, `primary_currency_code`, converted balances) are a separate contract. This probe only reads the conversion preference and any returned values; it does not enable conversion, create rates or establish the semantics of converted mode. M4.4 (or an explicitly approved earlier display task) requires a separate converted-mode probe before display changes.

## Run

From the repository root, with Docker Desktop running:

```powershell
node --test integration/foreign-amounts-contract.test.mjs
node integration/harness.mjs foreign-amounts
```

If the disposable project is stopped, use `node integration/harness.mjs up` first. The new command uses the existing guarded harness, pinned version, recorded disposable project, local hidden token prompt, identity check, and pre/post M0.3 fixture checks. Never run the probe directly against a personal backend. Output: `integration/.local/foreign-amounts-*.md`. No credentials or response headers are included; synthetic values only. A nonzero exit can mean a rejected or mismatched observation, not a harness bug. Inspect the generated report even when the process returns nonzero. Do not repeatedly rerun rejected writes.

## Matrix

PHP and USD must already be enabled with two decimal places, as in M0.3. Six fresh uniquely named accounts are created; the probe never edits pre-existing accounts or transactions. It disables rules/webhooks on transaction writes and leaves synthetic records for review. Twelve scenarios:

- ordinary withdrawal in PHP with USD original amount, and reverse currency orientation;
- ordinary deposit in USD with PHP original amount, and reverse currency orientation;
- initially ordinary withdrawal with no foreign amount;
- two-split withdrawal and two-split deposit with independent foreign amounts;
- existing cross-currency transfer orientation as a control;
- borrow, repay, lend and receive repayment with PHP cash and USD liability (asset-anchored hypothesis; do not assume it is supported).

Seven ordinary cases attempt description update, setting/replacing the foreign pair, changing the native amount without changing the foreign pair, clearing both foreign fields via null, and restoring the pair only after a verified clear. Update requests retain the original group title and split journal order. Each read-back checks IDs, amount strings, currency codes, date, endpoints and unrelated selected fields; account balance snapshots use the same historical closing date throughout. Native account changes are compared to a simple expected signed movement for the synthetic inputs, using integer cents (not floating point). Liability deltas are observations against the proposed orientation. If unexpected sibling or other unrelated metadata changes occur, or a foreign-only edit changes an ordinary native balance, stop further writes. No unsupported clearing workaround or automatic retry.

## Acceptance and limits

Review the actual report before production changes. Successful HTTP alone is insufficient; the field pair, signed native balance movements and preservation must agree. If liability movements fail or are ambiguous, retain the same-currency restriction. A returned foreign currency ID may legitimately change with its code. Unexpected order/identity changes stop the probe. Explicit null must read back as null; missing or ignored fields do not count as cleared. The mock suite exercises reporting and safeguards, not Firefly behavior. This matrix does not prove a third-currency replacement, foreign-only entry precision beyond the two enabled currencies, different timezones, native reporting classification, conversion-on semantics, or effects of automatic rules. Do not enable behavior beyond verified cases without additional evidence. No production UI, proxy policy or financial calculation changes in this patch.

## Live evidence and restricted implementation

Report `foreign-amounts-b0d89723b7.md` (Firefly 6.7.8, synthetic PHP/USD, conversion off): 12 creation cases, 10 accepted, 2 rejected; all 13 accepted creation balance checks matched. The 28 ordinary updates returned HTTP 200 and preserved unrelated fields; seven attempted null clears did not clear either field (14 mismatches). The original M0.3 fixture was preserved. Ordinary expense/income creation in both orientations, split expense/income, adding an original amount to an ordinary expense, native amount edits, and foreign amount edits passed. Foreign-only edits did not alter the native asset balance. Cross-currency transfer control passed. Liability repay and lend changed PHP cash by -112 and USD liability by +2; borrow and receive failed validation on foreign_currency_code. Do not enable partially verified cross-currency liability flows.

- Existing enabled-currency options populate the per-split original currency selector; selection excludes the account currency. New or changed foreign-pair writes use two-decimal currencies, as tested, with positive exact decimal strings. Other enabled two-decimal pairs follow the same documented schema but were not exercised live. No rate is fetched or inferred. Unchanged valid imported pairs are preserved, including unavailable/disabled currency options; edits requiring an unsupported precision remain restricted.
- A saved original currency code is fixed: null clearing was ignored, and third-currency substitution was not tested. Removal and replacement are not exposed. Empty selection is allowed before saving a new pair; incomplete, null, nonpositive and same-currency pair payloads are rejected by the relevant model and structural proxy checks. Existing transfer contracts are retained. Model guards are not record-level proxy authorization.
- Native amount is the account-currency amount, not the original currency amount. Transaction list and dashboard show the original amount as a separate informational line. Financial totals and native balance logic are unchanged. No converted-primary display changes or liability changes.
- Original group title/journal IDs and untouched metadata survive partial updates. Stale-record check remains; accepted foreign-income/expense writes are read back to verify native/foreign pairs, using existing journal IDs for edits. Warn without retry if read-back differs or is unavailable (automatic rules and webhooks were disabled by the live probe, but normal Ledgerly behavior is retained).
- Tests: `node --test scripts/foreign-amount-model.test.mjs scripts/proxy-input.test.mjs`; `npm run check:parity`; `node integration/proxy-surface-audit.mjs`; `npm run --prefix e2e test -- --grep "foreign amounts|USD/PHP and PHP/USD transfer amounts|income and split expense"`. Vitest and application build/Playwright require the owner's installed dependencies. Verify native UI parity separately. This task does not establish conversion-on semantics, non-two-decimal pairs, foreign-currency replacement/removal or cross-currency liability eligibility.
