# C5 affected-route performance reference — owner approved

Decision: 2026-12-02, owner explicitly approved C5 baseline in development chat ("approve C5 baseline"). M3.1c is accepted with the documented mobile transaction measurement variability. This closes the pre-UI baseline gate, not the final release performance gate. Revision 3.4 remains authoritative; no acceptance thresholds or production permissions are changed.

## Immutable reference

Released v1.2.0 commit `5425f55bf3f4a168e8b2a68f14393be689bfd5fa`; Lighthouse 13.5.0, Chromium 148.0.7778.96, Node v26.13.1, Windows x64, light theme, fresh headless browser per audit, simulated throttling. Synthetic production demo fixture: 30 groups / 30 journals / 6 accounts. Owner conditions: AC power, headless via Termux SSH, broken LCD, background workload unknown. Desktop 1280×900 DPR1, CPU 1×; mobile 412×823 DPR1.75, CPU 4×. Full settings, fixture hashes and toolchain inventory are in retained metadata. Routes: `/transactions?period=This%20year` (30 loaded entries, verify the same population for later comparisons) and `/accounts/1` (Checking). These are not measurements against the live Firefly backend.

| Route / device | Original runs | Performance median | Accessibility | FCP ms | LCP ms | TBT ms | CLS | Script bytes | Requests | Spread |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| transactions / desktop | 99 / 100 / 100 | 100 | 100 | 225.99 | 784.35 | 3.00 | 0.000522 | 271769 | 27 | 1 |
| transactions / mobile | 86 / 82 / 80 | 82 | 100 | 770.65 | 3526.98 | 366.17 | 0.000215 | 271769 | 27 | 6 |
| account-detail / desktop | 99 / 99 / 99 | 99 | 96 | 226.27 | 885.50 | 7.00 | 0.002142 | 409358 | 32 | 0 |
| account-detail / mobile | 70 / 71 / 66 | 70 | 96 | 770.52 | 4233.49 | 612.50 | 0.000000 | 409358 | 32 | 5 |

## Targeted repeat and owner exception

Original mobile transaction series 86/82/80 (median 82, spread 6) exceeded the five-point review trigger. The first repeat stopped before any audit on a JSON metadata comparison bug (undefined integrity field). The corrected repeat retained the original evidence and produced 81/84/68 (median 81, spread 16), accessibility 100, FCP 778.05 ms, LCP 3596.64 ms, TBT 399 ms, CLS 0.000215, 271769 script bytes and 27 requests. The third repeat had TBT 994.98 ms; cause unconfirmed. Both summaries retain their review flags. Same release, fixture, dependency locks, browser and recorded conditions; actual thermal and background workload equivalence unproven. The owner accepts this limitation and retains the **original** 82 as immutable reference, not the repeat median or a selected best run. No further repeat is required for this checkpoint; no raw evidence is replaced.

## Future gates

Keep all original and repeated raw reports. Compare affected routes/device configurations against these original medians with comparable production fixture, tool versions, route, theme, cache, viewport and throttle settings; investigate sustained cumulative drops greater than five points and loss of material improvements per Revision 3.4. Repeat noisy comparison results and investigate LCP, TBT, CLS and accessibility alongside scores. Do not silently waive confirmed regressions or use variability as an automatic tolerance. Owner resolves exceptional trade-offs. The 90+ performance goal remains; mobile reference scores below 90 do not establish release readiness. Historical manual dashboard baseline (desktop 100/mobile 79) remains separate and unchanged. New route measurements are not comparable to existing-route references.

## Evidence retention

Windows local directories (relative to repository):

- `integration/.local/c5-v1.2.0-headless/` — original 12 audits plus 3 JSON metadata/summary files.
- `integration/.local/c5-v1.2.0-headless-mobile-repeat/` — failed zero-audit attempt, retain diagnostics.
- `integration/.local/c5-v1.2.0-headless-mobile-repeat-corrected/` — 3 additional audits plus 3 JSON metadata/summary files.

Uploaded evidence archive SHA-256 (archive bytes, not re-compressed copies):

- `M3.1-C5-baseline-evidence.zip`: `a63fc72305e8c5df1ba4ec5e602cd529a2f279150d0eefb246a9b79cf1ad4940`
- `M3.1-C5-mobile-corrected-evidence.zip`: `7b26e6ec4ddb170060674f152597cb0d27c3814fe63446ed26dfc2da8166e3d3`

All 15 original JSON file hashes matched the corrected repeat metadata; all 15 raw performance scores and medians independently matched the summaries. Both completed series reported zero unexpected upstream requests. Evidence remains local; no raw reports added to Git.

## Resume

M3.1d — reconciliation interface, under approved restricted Outcome B. Begin with existing model and read-only adapter. No reconciliation writes, permission promotion, release or automatic performance acceptance authorized by this decision.
