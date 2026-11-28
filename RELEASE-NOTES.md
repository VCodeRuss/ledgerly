# Ledgerly v1.0.0 — initial source release

**Draft release notes — publish only after the release gate and explicit owner authorization.**

Ledgerly is an independent, self-hosted frontend for an existing Firefly III installation. All financial data and accounting remain in Firefly III. Ledgerly has no separate financial database.

## Highlights

- Responsive light and dark interfaces for accounts, transactions and financial management.
- Income, expenses, splits, transfers, budgets, categories, tags, subscriptions, savings goals, recurrence management, rules and reports.
- Multi-currency management and native-currency net worth, with an explicitly labeled account-balance fallback when native summaries cannot be verified. No cross-currency combined net-worth conversion.
- Optional link to a separately installed Firefly III Data Importer.
- Server-side token handling, encrypted HttpOnly session cookies, restricted API forwarding, write-origin checks and production CSP.
- Local Docker build and deployment instructions for an existing Firefly III backend; no automatic seeding or backend database migrations.

## Compatibility and verification

Development and owner-tested backend baseline: Firefly III 6.7.8, REST API v1. Node.js 22.12+ for local development; Docker deployment uses a Node.js 22 base. Compatibility with other Firefly versions is not established. The owner’s clean-checkout automated Chromium run passed 12/12 scenarios against synthetic fixtures. Screenshot automation passed 2/2. These results do not establish full live-backend, all-browser or deployment acceptance. See the release checklist for the outstanding evidence.

## Known limitations

- Reported simulated-mobile Dashboard Lighthouse performance: 77 against the target of 90, accepted for v1.0 only. Desktop performance was reported as 99.
- Minor mobile budget-month input truncation observed in screenshot review.
- Firefly III owns native scheduled recurrence execution, database backups, restore and backend administration. Ledgerly does not implement those operations.
- See SPEC.md for explicitly deferred features.

## Installation and license

Follow the production Docker instructions in [README.md](README.md). Start with a disposable backend when evaluating the application, keep private configuration outside source control, and configure HTTPS for non-loopback access. Initial distribution is source only, not a published image or hosted service. Original Ledgerly code is AGPL-3.0-only; third-party material retains its applicable terms. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
