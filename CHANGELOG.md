# Changelog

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
