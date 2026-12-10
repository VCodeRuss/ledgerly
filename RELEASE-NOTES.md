# Ledgerly v1.4.1 — Cash accounts and multiple origins (candidate)

**Preparation only — not yet released.** Builds on v1.4.0 Architectural Vault. Firefly III 6.7.8 is the tested backend baseline. No backend migration, new accounting engine or full parity claim.

## Changes

- Explicit internal cash payer/payee for income and expenses; preserve named counterparties, metadata, cloning and mixed expense splits. Asset cash wallets remain distinct. See [cash counterparty](docs/CASH-COUNTERPARTY.md).
- Multiple comma-separated `LEDGERLY_ORIGIN` values. Per-Host origin matching, secure HTTPS cookies even alongside HTTP loopback, strict cross-origin write rejection and health-check compatibility. Trusted HTTPS proxy must preserve Host and Origin and keep direct app access private.
- Original contributions: Kevin, PR #1 (`540a57455834273c399e3cc1adfe1bfa53b4c622`) and PR #2 (updated head `1de362c8291c4dd373b0eb3ae114059f0c6097ce`, four original commits), with maintainer safety corrections. The earlier reviewed PR #2 patch (`ecddbd921cd7bf4d9e385a17ca816b2fce6c1b82`) remains historical evidence. Internal cash counterparties display as `(cash)` by API type, without renaming accounts or changing writes.

## Retained evidence and limitations

Accepted development-tree PR.2 live test on disposable Firefly III: 3 accounts, 4 groups, 7 updates; exact PHP 11.00 wallet balance, existing 390 accounts and 168 groups/201 journals passed preservation checks. Rules/webhooks suppressed; same-currency PHP and existing internal cash account only; first-use provisioning verified in separate native REST probe. Native net worth and simulated preference-read failure fallback verified. Foreign/association combinations, recurring/liability/bulk workflows and native UI equivalence remain open. PR.3 development-tree offline regression: 616 unit tests, 35 fixture browser passes, including mixed-origin HTTPS with a self-signed test certificate. Not production certificate trust or external reverse proxy validation. These are retained development results, not isolated candidate results. All 1,305 development closure obligations at RC.0b.4k remain open. Public ledger retains its own baseline classifications.

No new dependency resolutions. Prior mobile performance exceptions and 90+ optimization target remain. Existing non-atomic reconciliation and external writer limitations remain. Fresh release-specific regression, security advisories, Docker runtime/health checks, AMD64/ARM64 packaging, exact per-image corresponding-source delivery and publication approval remain pending. Do not use the new tag before publication. Back up Firefly III and preserve existing reconciliation storage when updating.

## Runtime security refresh (10 December 2026)

The v1.4.1 candidate pins Node.js 22.24.0, released on 9 December 2026 with security fixes and bundled OpenSSL 3.5.10. The Debian glibc and system OpenSSL minimum-version safeguards remain enforced. The prior candidate passed 620 unit tests and 35 fixture browser tests; its application source and dependency lockfiles are unchanged. Fresh builds, targeted runtime checks, image scans, exact source records and final publication approval remain required for the refreshed runtime. See the [Node.js security release](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases). Historical v1.4.0 evidence below is not current runtime evidence.

---

## Historical v1.4.0 preparation evidence (not current candidate evidence)

# Ledgerly v1.4.0 — Architectural Vault

Presentation-focused update to the v1.3.0 Firefly III frontend. Firefly III remains responsible for accounting and balances; no backend modification or database migration is introduced.

## Highlights

- Architectural Vault visual identity with coordinated light and dark palettes, subtle surface separation and compact desktop density.
- Unified dashboard hierarchy for native-currency balances and existing cash-flow data, with clearer loading and unavailable states.
- Continuous Ledger transaction presentation and refined account register and detail layouts.
- Custom static Ledgerly brand mark, navigation and account glyphs, favicon, and Vault Entry connection screen.
- Existing authentication, financial calculations, API permissions and mutation safeguards retained; no new accounting features or dependencies.

## Compatibility and limitations

Firefly III 6.7.8 remains the tested backend baseline from v1.3.0; the supported REST contract and existing reconciliation restrictions are unchanged. Full Firefly III parity is not claimed. The separate development parity ledger retains 1,305 open obligations at RC.0b.4k; this UI-only release closes none of them. The isolated release candidate passed offline regression checks. Firefly III 6.7.8 remains the only tested backend baseline; the Tier 0 comparison against 6.7.15 was blocked by unavailable authoritative candidate schema. No re-pin or newer-version support claim. Final image and publication acceptance remain pending. Existing opt-in reconciliation, non-atomic batch operations, independent-writer limitations and native Firefly fallback remain as documented in the README. No broader cross-browser or architecture runtime compatibility claim is made.

## Retained UI-development evidence

Retained UI-development production fixture Lighthouse medians (desktop/mobile, light then dark): dashboard 100/82 and 100/80; transactions 100/83 and 100/83; account detail 99/72 and 99/74; account register 100/95 and 100/91. Mobile repeats: dashboard 82/84 (light/dark), account detail light 70, account register dark 92. All 60 audits reported accessibility 100; 154 current targeted contrast measurements passed. These measurements are from the accepted combined development source, not a fresh run on the isolated release candidate. Mobile performance exceptions were accepted for release preparation; formal C5 comparability is not established and the 90+ performance target and optimization obligations remain open. Static glyphs ship; optional glyph motion is deferred.

The accepted UI-development evidence also includes 582 unit tests and 37 fixture browser tests. The isolated candidate has combined unit evidence of 582/582 (567 retained and 15 targeted reruns), 8/8 synthetic browser checks, passing typecheck, lint, copy check, production build, static parity checks and proxy audit. No fresh isolated-candidate Lighthouse result or formal C5 comparison is claimed. Maximum CLS in the retained UI audits was 0.005599. Final release verification, dependency/base-image review and publication approval remain separate gates.

## Packaging, security and notices — preparation evidence (7 December 2026)

- The inspected local Linux AMD64 R5 image ran as UID 1000 in production with `DEMO=0`, returned HTTP 200 at the connection screen and rejected an invalid Host header with HTTP 403. This is not validation of a published digest or ARM64 runtime.
- R5 updated three Debian OpenSSL packages to `3.5.10-1~deb13u1`. Its scan detected zero secrets and 200 package-level vulnerability findings: 12 unknown, 72 low, 70 medium, 46 high, zero critical and zero reported fixable high/critical at scan time. These are historical findings, not a vulnerability-free claim or a final-image scan. The inherited high findings require a recorded residual-risk disposition before release.
- Runtime package-manifest inspection did not find the affected minimatch versions; bundled-code absence was not independently proved. The low development-dependency advisory remains a remediation obligation. Production npm audit reported zero findings on the reviewed lockfile.
- Node reported separately bundled OpenSSL 3.5.9. The announced December 9 Node 22.x security release will be assessed after publication of its advisories; no final security acceptance or vulnerability-free claim is made. Recommended deployment: non-root, no privileged mode, no unnecessary host mounts, `no-new-privileges` and least capabilities, subject to deployment requirements.
- The corrected source candidate preserves exact upstream notice texts and the [runtime source index](licenses/runtime-v1.4.0/SOURCE-INDEX.md). Debian exact-version source metadata was located for 56/56 packages; 32/34 upstream source and patch locators were reachable. Those earlier libtiff and Fontconfig locator failures were resolved by alternate source archive retrieval. The corrected packaging disables the unused Next.js image optimizer and prunes Sharp/libvips from the standalone output before runtime copying. Exact per-image source records and final image verification must be reconciled before publication; maintained source delivery remains a distributor responsibility. No legal clearance is claimed.

## Updating

After publication, pin `ghcr.io/vcoderuss/ledgerly:1.4.0`, pull the image and recreate only Ledgerly. Keep existing Firefly and session configuration, and preserve reconciliation evidence/checkpoint storage. Back up Firefly III first. The intended image targets are Linux AMD64 and ARM64; published manifest and runtime verification must be reported separately.

See the [README](README.md), [changelog](CHANGELOG.md), [release checklist](RELEASE-CHECKLIST.md) and [parity ledger](docs/PARITY-LEDGER.md). Original code remains AGPL-3.0-only. Prior release evidence remains in the v1.3.0 changelog and release history.
