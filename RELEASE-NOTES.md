# Ledgerly v1.3.0 — Reconciliation update

Ledgerly adds statement reconciliation to its existing Firefly III frontend. Firefly III remains responsible for accounting and balances; no backend modification is required.

## Highlights

- Statement preview and reconciliation history.
- Opt-in Apply and recorded Undo for verified flag-only PHP/USD transaction shapes, including eligible split groups.
- Minimal REST payloads, independent readback, persistent operation recovery, and safeguards against overlapping Ledgerly mutations.

## Compatibility and limitations

Tested on stock Firefly III 6.7.8. The 12-case compatibility matrix, production browser Apply/Undo after restart, and controlled lost-response/worker-contention scenario passed on a disposable backend. This does not establish full native parity. Correction creation, arbitrary historical Undo and unverified transaction shapes remain restricted. Batch operations are non-atomic, and independent Firefly clients can still write concurrently. Reconciliation is disabled by default; see the [README](README.md) for opt-in storage setup and recovery guidance.

Current synthetic initial-load Lighthouse medians (desktop/mobile) are 100/77 on transactions and 99/66 on account detail. The mobile variability exception is accepted for this release; the final 90+ goal remains.

## Updating

After publication, pin `ghcr.io/vcoderuss/ledgerly:1.3.0`, pull the image and recreate only Ledgerly. Keep existing Firefly and session configuration, and preserve any reconciliation evidence/checkpoint storage. Back up Firefly III first. No Firefly database migration is performed by Ledgerly.

See the [changelog](CHANGELOG.md), [release checklist](RELEASE-CHECKLIST.md) and [parity ledger](docs/PARITY-LEDGER.md). Original code remains AGPL-3.0-only.
