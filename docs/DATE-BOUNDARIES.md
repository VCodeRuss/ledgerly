# P1 — Calendar dates and endpoint-specific boundaries

Baseline: Ledgerly v1.1.0 / Firefly III 6.7.8. No new API routes, permissions, writes, money calculations or UI restyling. The date helpers are in `lib/firefly/calendar-date.ts` and are used by account activity/history, transaction filters/search, dashboard snapshots, subscription range construction and report validation/requests. Existing public model exports remain available.

## Date semantics

- Date-only values are Gregorian `YYYY-MM-DD`, validated by round trip. Calendar arithmetic uses UTC day indices only as a timezone-independent calculation; it does not convert transaction instants to UTC dates. Invalid days, including rollover such as February 30, are rejected.
- Browser-local today and period presets retain the current browser clock semantics. `localDay` must not be replaced by `toISOString().slice(0,10)` when determining today's local date.
- Transaction display/filtering retains the calendar-date prefix Firefly returns, including offset-bearing timestamps. No assumption that converting every timestamp to UTC or the browser timezone reproduces the financial administration's reporting day. Earlier native verification was limited to +08:00. If an API returns a timestamp in a different offset than its date-query normalization, equivalence is not established; compare raw returned values, backend inclusion and native UI before changing this policy. The exploratory `reportDay` in `integration/audit-contract.mjs` is an explicit reporting-zone candidate, not proof that Firefly normalizes that way.
- An inclusive range includes both selected dates. Account transaction results are groups: restrict each displayed split, not just each group. Keep the original selection in the UI and pagination key; the widened read range is a transport detail. P2 will handle completeness; P1 does not force eager pagination.

## Endpoint policies

| Read | Policy | Evidence / limitation |
| --- | --- | --- |
| `GET /v1/accounts/{id}/transactions` | Equal start/end widened to the next calendar day (previous day at the four-digit upper bound), then local split filtering on the original selection. Multi-day ranges unchanged. | Existing M1 workaround and owner-reported live +08:00 test. Invalid ranges now rejected before sending. |
| `GET /v1/transactions` | Exact inclusive date-only request; local split filter. | Earlier +08:00 read-only probe passed. Not widened. |
| `GET /v1/search/transactions` | Existing wider date-after/before operators, original split range applied locally. | Calendar arithmetic shared; backend search behavior still needs relevant M2.6 live verification. |
| `GET /v1/bills` | Existing dashboard/subscriptions multi-day windows. Equal/reversed/invalid ranges rejected locally; never use wider-range paid/expected aggregates as single-day figures. | Equal dates rejected in prior live observations. There is no single-day bills range selector in current UI. |
| `GET /v1/insight/*` | Report date range passed unchanged, including single-day range. | If backend rejects a single-day query, existing error state remains; do not widen totals or invent values. Live single-day behavior for individual insight endpoints remains to verify. |
| `GET /v1/summary/basic` | Regular dashboard range unchanged. Historical closing-balance snapshots use previous-day start and selected-day end, consume only net worth from the returned window. | Existing snapshot convention, native balance scope remains P5. No widened income/spending calculations. |
| Budget reports | Exact selected query dates; existing full budget-limit overlap semantics and disclosure unchanged. | Budget period validation and limit writes are resource-specific; not reworked in P1. |

Account form dates, recurring date-time writes, rule execution date bounds and calendar picker rendering are not rewritten. Their endpoint-specific write contracts require separate verification in the applicable feature task. All monetary values remain untouched.

## Verification

- `node --test scripts/calendar-date.test.mjs` executes the actual dependency-free TypeScript helper through the installed TypeScript compiler in separate processes with `TZ=UTC`, `Asia/Manila`, and `America/New_York`. Covers invalid dates, leap/month/year boundaries, DST-day arithmetic, single-day account read widening, split inclusion, unchanged report bounds, snapshot-only window and bills rejection. No Firefly instance required.
- `npm run --prefix e2e test -- --grep "date boundaries"` runs the existing isolated production-build fixture runner and two new browser scenarios. Account activity uses intentionally mixed-date synthetic splits to verify the original selection; the report scenario checks outgoing income/expense request bounds. This is not proof that Firefly accepts mixed-date splits on write. No real token or Docker reset needed. Existing Vitest transaction/report tests gain two regressions including CSV range preservation.
- `npm run check:parity` checks updated evidence rows. Native UI inventory remains pending.
- `node --test integration/audit-contract.test.mjs` is offline only. The existing `audit-contract` harness subcommand makes synthetic writes on the disposable instance; do not run repeatedly or against a personal instance simply to clear P1. Live backend date normalization across UTC, +08:00 and a negative offset and equal-range insight behavior remain unresolved; verify via controlled disposable configurations before claiming cross-zone backend equivalence (and before relying on such assumptions for M3/M6). No fresh live probe or performance benchmark is claimed for this patch.
