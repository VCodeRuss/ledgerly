# Ledgerly v1.2.0 — Transaction completeness update

Ledgerly expands transaction management for an existing Firefly III installation, while keeping all financial data and accounting in Firefly III.

## Highlights

- Foreign-currency income and expenses: record both the account-currency amount and the original foreign amount.
- Transaction references, external identifiers, URLs and additional accounting dates.
- Transaction relationships and eligible savings goal-linked transfers.
- Advanced search, saved filters and review-before-save transaction cloning.
- Bulk previews, confirmation and individual operation results, including ordinary expense counterparty reassignment.
- Improved handling of reconciled and special entries, edit preservation, date ranges, split pagination and request validation.

## Compatibility and limitations

Tested backend baseline: Firefly III 6.7.8 (REST API v1). The live disposable tests verified the restricted contracts, not every possible account/currency configuration. Saved foreign pairs cannot be removed or switched to another currency; existing goal-linked transfers are read-only; existing link notes cannot be edited. Bulk operations are non-atomic. Reconciliation, combined converted net worth and full native UI parity remain outside this release.

## Updating

For an existing GHCR Compose installation, pin `ghcr.io/vcoderuss/ledgerly:1.2.0`, pull the image and recreate only Ledgerly after publication. Keep the existing session secret and Firefly configuration. Ledgerly does not migrate the Firefly database. Back up Firefly III before upgrading.

See the [README](README.md), [changelog](CHANGELOG.md) and [release checklist](RELEASE-CHECKLIST.md). Original code remains AGPL-3.0-only.
