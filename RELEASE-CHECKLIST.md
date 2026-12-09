# Ledgerly v1.4.1 — Release checklist

**HOLD — candidate assembly only.** MASTER-SPEC Revision 3.8 governs; RC.0b.4k and all 1,305 development obligations preserved. No publication or personal backend access authorized.

- [ ] Verify pinned published baseline, original contributor Git ancestry and isolated exact allowlist; preserve development tree and evidence.
- [ ] Verify isolated candidate regression, copy, parity inventory and mixed HTTP/HTTPS browser case.
- [ ] Review current dependency and Node/base-image advisories; resolve or explicitly adjudicate residual risks.
- [ ] Build and verify both platform images, exact runtime security, non-root, DEMO=0, secrets, origin/health checks and corresponding-source inventory; preserve verified image identities.
- [ ] Final owner review and separate publication authorization; publish matching source and exact verified images, verify registry integrity.

---

## Historical v1.4.0 checklist (retained, not current acceptance)

# Ledgerly v1.4.0 — Architectural Vault release checklist

**HOLD — release preparation only, as of 7 December 2026.** No tag, push, public image or personal deployment authorized. Scope: isolated presentation-focused release, including the explicitly authorized removal of unused runtime image optimization, packaging and notices; no new parity closure. Retain all 1,305 open obligations at RC.0b.4k. MASTER-SPEC Revision 3.8 governs; this checklist does not amend it.

## Completed evidence (reuse where inputs remain applicable)

- [x] Isolated candidate derived from reviewed v1.3.0 baseline plus accepted UI changes; no unfinished parity work included.
- [x] Version metadata synchronized to 1.4.0; app dependency resolutions unchanged.
- [x] Offline combined unit evidence: 582/582 (567 retained, 15 rerun); 8/8 candidate synthetic browser checks; typecheck, lint, copy, build, static parity and proxy audit passed.
- [x] Accepted UI-development evidence: 48 Lighthouse audits plus 12 repeats, accessibility 100, maximum CLS 0.005599 and 154 passing contrast observations. Mobile exceptions documented; formal C5 comparability unestablished. No fresh isolated-candidate Lighthouse claim; 90+ target and optimization obligations retained.
- [x] 18 new synthetic screenshots and all historical README media retained. No new video link required.
- [x] Candidate and available local-history secret/privacy review completed for the reviewed earlier tree; no unresolved scanner findings after individually reviewed false positives. Review final changed artifacts, not the entire history again without cause.
- [x] R5 local AMD64 production smoke, Debian OpenSSL remediation and image scans completed; zero detected secrets, zero reported fixable high/critical at that scan. Residual findings remain; not final-image acceptance.
- [x] Exact upstream license materials retrieved; corrected notice candidate prepared. Debian source metadata 56/56 and upstream locator reachability 32/34 recorded; not full corresponding-source delivery.

## Remaining pre-publication acceptance

- [ ] Verify the native image optimizer is excluded before runtime layers are created. Retain exact upstream notices and reconcile final architecture/version-specific source indexes and maintained source access. Earlier libtiff/Fontconfig locator exceptions were resolved. No legal-clearance claim.
- [ ] Assess current inherited advisories; assess the announced December 9 Node security release when its details become available (not a prerequisite to this release). Obtain approval for any necessary dependency/base change outside the notice-remediation scope. Record residual risk disposition and owner acceptance; no blanket vulnerability waiver.
- [ ] Verify the final candidate and image with proportionate checks based on actual changed inputs; retain earlier applicable evidence. Confirm image contents, non-root production, secret/privacy checks and relevant security findings. Reconcile retained performance evidence/accepted exceptions; perform targeted additional verification only where required by changed inputs or master. Do not claim final performance or full parity closure.
- [ ] Recheck authoritative Firefly III stable version and relevant changelog/schema per MASTER-SPEC compatibility gate. Earlier Tier 0 attempt against 6.7.15 blocked by candidate schema availability; retain blocker if still unresolved, no re-pin or new compatibility claim. Any required live disposable checks require separate owner authorization. Never access personal backend.
- [ ] Reconcile final README, changelog, release notes and exact public file inventory with actual final image and source evidence. Confirm remote refs and tag absence; obtain explicit owner acceptance and separate publication approval. No blanket staging or moving existing release tags.
- [ ] Coordinate source availability with binary distribution. Inspect actual GHCR manifest/digest and relevant platform evidence; AMD64 local smoke is not a published-image or ARM64 runtime test. Record untested architectures and any separately authorized disposable install/restart verification. Publish matching release notes; personal upgrade is separate.

See [release notes](RELEASE-NOTES.md) and [third-party notices](THIRD-PARTY-NOTICES.md). Historical checklists below are retained as evidence, not current v1.4.0 gate wording.

---

# Ledgerly v1.2.0 release checklist

## Candidate evidence

- All seven foundation tasks and six M2 feature implementations delivered, with documented restrictions in `docs/`.
- Disposable Firefly III 6.7.8: selected-group expense PUT returned 200, moved 2/2 journals, zero unexpected or unrelated changes, balance and original fixture preserved. Cross-page split fragments verified against group detail.
- Prior browser run: 32/33; corrected bulk preview passed 1/1 in a targeted rerun. Final integrated run after the production pagination correction has not been supplied.
- Production pagination fix: 26 isolated pagination tests and 289 combined isolated tests reported passed; full application integration remains a separate check.
- Native UI parity walk, conversion-enabled semantics, fresh Lighthouse measurements and broader browser coverage remain outstanding. No claim of full parity or a new image scan.

## Pre-publication gates (record actual outcomes locally)

- [ ] Apply all M2 patches and final pagination fix; review exact working tree and dependency changes.
- [ ] Synchronize root package and lockfile versions to 1.2.0 without changing dependency resolutions; refresh dependency-license inventory.
- [ ] `node --test scripts/*.test.mjs integration/*.test.mjs` (use explicit file enumeration on shells without glob support).
- [ ] `npm run check:parity` and `node integration/proxy-surface-audit.mjs`: 244 schema operations, 80 reviewed browser operations, zero mismatches.
- [ ] `npm audit` and `npm audit --omit=dev`; verify the Windows cross-spawn advisory is resolved in the actual local lockfile.
- [ ] `npm run --prefix e2e test`: 33 browser scenarios and all application check exit codes zero; disposable account regression per integration README.
- [ ] Review privacy/secret scan, exact staged source, dependency notices and any release limitations. Do not commit private configuration, test reports or financial records.
- [ ] Owner approves release and pushes reviewed commit and new stable tag (never move an existing release tag).
- [ ] GHCR workflow succeeds; inspect both platform manifests, review image security and notices, test image-only install/restart with disposable backend.
- [ ] Publish matching GitHub release notes; update personal Ledgerly only after image verification.

## Historical v1.0 checklist

The following is retained as historical evidence, not the current release gate.

<details>
<summary>Original v1.0 publication checklist</summary>

# Ledgerly v1.0 — T4B.2 publication gate

**Status: HOLD — 1.0.0 source release prepared; publication not authorized.** Scope: SPEC.md revision 1.3, Sections 10–11; Phase 4B Release Pack. No new features. Evidence below is dated 28 November 2026 unless updated. “Reported” means owner evidence or earlier handoff, not an independent repeat of the test. Only use the disposable Firefly III instance for live acceptance.

## Evidence and gate

| Section 11 requirement | Evidence available | Remaining acceptance |
|---|---|---|
| FR-1–16 and pre-release tasks | Phases 0–4A reported delivered and tested by owner; approved T4B.1 copy cleanup and performance patches present; T4.3 production packaging delivered | Confirm integrated feature checklist against Section 6 and manual flows in e2e/README.md, including accounts/categories/tags/goals/recurrences/rules. |
| Unit tests, typecheck, lint, build, E2E | Owner screenshots: 12/12 Playwright scenarios passed in 1.7 minutes after locator fix; clean-checkout rerun passed 12/12 in 1.1 minutes on 28 November 2026, Node v26.13.1 and Playwright 1.60.0 (previously reported environment). Production Next.js 16.4.6 starts. Fixture tests previously 2/2 passed. | Record actual `Application check exit codes` for typecheck, lint, test, build, and shell exit code. Browser screenshot alone does not establish unit/typecheck/lint. Synchronize owner E2E manifest and lockfile. |
| Native USD/PHP totals, amounts, historical currencies, subscription linkage | Automated synthetic frontend scenarios passed | Compare exact amounts, native net worth/as-of date, currency history, and linked payment effects against stock Firefly III 6.7.8 using disposable records only. No mock accounting claims. |
| Section 7 UI, performance, accessibility, keyboard and list performance | Desktop Lighthouse performance 99 reported; mobile performance 77 and accessibility 100 reported; 1440x900 and 390x844 demo responsive/theme tests passed | Record desktop accessibility result and audit configuration, keyboard, target browsers (Chrome, Firefox, Safari and mobile Safari/Chrome), visual review and 1,000-transaction scroll/virtualization. Mobile 77 vs 90 is the owner-accepted v1.0-only documented exception; original target remains. |
| Stock Firefly III, demo mode, upgrade and restart, token security, cron | Owner terminal screenshot shows production recreate/stop and development restart; synthetic session restart, demo read-only and origin/CSP tests passed | Finish T4.3 README checks: actual stock login, restart/data preservation, clean install, non-root runtime/no seed/no secrets, HTTPS flags, CSP console, optional importer, native scheduled recurrence while Ledgerly is stopped. Preserve all existing volumes. |
| README, env example, versions, limitations, licensing and privacy | Packaging README + env example; revised README and preliminary notices/inventory; limited source scan below | Screenshot capture passed 2/2 and visual review recorded minor budget input issues; dashboard captures recommended. Owner approved AGPLv3; full required notices, corresponding-source review, full source/history/privacy scan and final approval remain open. |

Do not mark the release accepted merely from the browser pass. Record PASS/FAIL/NOT RUN with date, version and short evidence for each open item. Do not share PATs, private financial records, cookies, raw scan findings or private paths. No automatic publish, push, tag or release is included. Version metadata has been prepared for 1.0.0.

## Demo screenshots

The optional screenshot mode runs the existing isolated production runner, with its known demo fixtures and a fresh browser context. It does not connect to your Firefly instance. Capture test routes are restricted to the owned demo origin and require visible demo/read-only markers. The default 12-test suite is unchanged. The screenshot run performs the same prerequisite app checks, but selects only the two capture tests and stores its reports separately. No browser screenshot was captured in the authoring environment.

From project root in PowerShell, with the already installed Playwright 1.60.0:

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = "$env:LOCALAPPDATA\ledgerly-pw160"
$env:LEDGERLY_RELEASE_SCREENSHOTS = '1'
try {
    npm run --prefix e2e test
    $captureExit = $LASTEXITCODE
} finally {
    Remove-Item Env:LEDGERLY_RELEASE_SCREENSHOTS -ErrorAction SilentlyContinue
}
"Capture exit: $captureExit"
Get-ChildItem .\e2e\release-screenshots -Recurse -Filter *.png
```

Expect two capture tests and eight PNGs in newly created desktop/mobile directories (dashboard and budgets, each light/dark, 1440x900 and 390x844). Check the actual images individually for demo label, plausible fictional values, no real names/transactions/tokens, no loading/error artifacts, theme and clipping. Capture success is not approval. Keep drafts ignored; after review, manually copy only approved PNGs to a public docs/screenshots directory and add descriptive README image links. Never commit the raw traces/reports, screen captures of a connected backend, or unreviewed screenshot folders. If a capture fails, send sanitized error text, not real ledger screenshots.

## Local source and history privacy scan

Authoring review reconstructed the supplied ZIP and T4.3/T4.4/selector patches. A limited regex pass inspected 234 readable files (PDF text extracted; generated tsbuildinfo excluded). Patterns covered common PAT/key prefixes, private-key headers, selected credential assignments, consumer email addresses and personal-looking paths. No matches for those credential/email patterns; 47 path-pattern hits (45 generic Windows project path occurrences in historical task notes; two generated API `/users/{id}` route matches). The dev Compose uses env substitutions; example environment contains no usable secret. Demo fixture account/budget/subscription names inspected were generic. This is not a guarantee of no secrets or personal data; arbitrary credentials, names, screenshots, binary metadata and all history were not exhaustively verified. No `.git` history was supplied. Local changes, including owner's test lockfile, were not available.

Before any push, review the actual intended public tree (including untracked files intended for release) and all history. Keep `.env*` except `.env.example`, launcher secrets, database files, local volumes, backups, test reports, patch ZIPs, handoff PDFs/audits and build caches out of the public tree. Historical task notes contain machine-specific instructions; review or omit them. The patch adds ignore rules; ignores do not untrack already committed files.

From an existing local Git repository (do not create/commit/push one automatically):

```powershell
git status --short --untracked-files=all
git ls-files
git rev-parse --is-shallow-repository
git log --all --format='%h %ad' --date=short
```

Inspect privately. If there is no repository or it is shallow, do not claim a full history scan; obtain the complete local history first, where one exists. Review tracked and intended newly added files, including docs, demo JSON, generated schema, configs, screenshots and metadata. Check committed env/cache/archive/backup paths explicitly, including deleted files in past commits. Install a trusted current [Gitleaks CLI](https://github.com/gitleaks/gitleaks) locally and run from the root:

```powershell
gitleaks git --redact=100 --log-opts="--all --reflog" .
$historyExit = $LASTEXITCODE
"History scan exit: $historyExit"
```

This scans reachable Git history and reflog revisions; inspect any additional historical copies, dangling objects, old archives and other clones separately. For the intended source tree, prepare a separate private candidate directory containing only reviewed intended public files (including new files, not .git, private env, volumes or caches). Run `gitleaks dir --redact=100 <candidate-directory>` against that directory and record its exit code. Do not put report outputs in the public tree. Investigate every finding locally; scanner results alone do not identify personal names, account numbers, balances or embedded image/metadata content. If actual secrets ever entered history, stop, revoke/rotate them, then plan cleanup separately; no automatic history rewrite. Record exact coverage, findings disposition and final scans. If no Git history exists, record that fact and scan the complete candidate before the first commit. Owner confirmed no Git repository in the original project.

## Licensing and version decisions

See THIRD-PARTY-NOTICES.md and docs/dependency-license-inventory.csv. The inventory is based on the root lockfile and is not a complete legal clearance. The exact runtime artifact and test lockfile remain unreviewed. Owner approved AGPLv3 on 28 November 2026; first-party metadata uses `AGPL-3.0-only`, and the full license and initial attribution files are supplied. This does not establish rights to all third-party material or complete compliance. Verify attribution, upstream schema and generated-artifact provenance, exact required third-party license texts, and applicable corresponding-source/interactive-notice obligations before release. First public artifact is planned as source-only; no prebuilt image is authorized. Before any hosted public deployment, provide applicable legal notices and a prominent accessible source offer for the exact running revision as required by AGPL; no public source URL or UI offer has been implemented. Review the actual local E2E lockfile, redistributed browser bundles and exact container contents separately. Record final owner approval. Root package and lockfile metadata now specify 1.0.0; no tag has been created. The reconstructed candidate pins the owner-tested Playwright 1.60.0; copy and verify the owner-generated E2E lockfile before release. No tag has been created.

## Owner sign-off (all required)

- [ ] Integrated Section 11 checks and actual command results recorded.
- [ ] Production/disposable Firefly III compatibility, recurrence and native currency acceptance verified.
- [ ] Desktop/mobile, keyboard, list, browser and screenshot visual checks verified; mobile performance exception documented.
- [ ] Complete candidate-source and full available-history secret/privacy review completed; no unresolved findings.
- [x] Owner approved AGPLv3 as first-party licensing direction (28 November 2026); version 3 license text included.
- [ ] First-party attribution confirmed; upstream and third-party license compliance, full required notices and corresponding-source obligations resolved.
- [ ] Final public source tree reviewed, with no private data or files. Runtime-image redistribution is excluded from this release and requires its own review.
- [ ] Explicit owner approval to publish (not inferred from `next`).

Until all items are resolved, keep release status HOLD. Do not publish or tag automatically even after approval; publication is a separate explicitly authorized operation.

## Candidate preparation (28 November 2026)

The owner confirmed the working directory is not a Git repository; no local Git history is available there. A separate source-only candidate was reconstructed from the handoff and six patches. Four reviewed demo Dashboard PNGs are included; raw captures and internal handoff documents are excluded. The candidate is not the exact current local working tree: the owner-generated E2E lockfile and any unreported changes are unavailable. Playwright manifest synchronized to 1.60.0; root package version was subsequently prepared as 1.0.0. Compare local source, add the verified E2E lockfile, scan the exact candidate, and perform clean-checkout verification. All applicable licensing, manual acceptance, and publication approval gates remain open. No Git initialization, public hosting, registry image, or publication is authorized.

## Final preparation record (28 November 2026)

- Clean-checkout browser run: **PASS**, 12/12 in 1.1 minutes, owner screenshot. Earlier fixture tests: 2/2 passed. Earlier screenshot automation: 2/2 passed; four Dashboard images approved. No browser rerun is required solely for the metadata/documentation patch.
- Gitleaks 8.30.1: **PASS for the previous candidate**, 2.73 MB scanned, no leaks found, exit 0, owner terminal screenshot. Rescan the final modified source and synchronized E2E lockfile before the first commit. No Git history exists in the original project.
- Typecheck, lint, Vitest and build: the runner reached browser execution (build prerequisite succeeded); actual individual exit codes and final process exit have not been supplied. Record the earlier `Application check exit codes` line rather than repeating the browser suite.
- Live stock Firefly III production login, data persistence, clean Docker setup, security headers/cookies, native recurrence, financial correctness and remaining UI checks: not independently confirmed in this conversation. Reuse actual previous owner results; list unrun items explicitly. Only the mobile performance exception (77 vs 90) has been accepted.
- Licensing: owner approved AGPL-3.0-only; root license and source attribution are included. The source candidate does not contain installed dependencies, fonts as standalone binaries, compiled bundles, browser binaries or Docker images. Review the actual included source notices and rights, exact vendored upstream schema and generated artifacts; review dependency licenses for any later redistributed runtime assets separately. The direct upstream schema download was blocked by DNS in the authoring environment. See [publishing procedure](PUBLISHING.md) and [third-party notices](THIRD-PARTY-NOTICES.md).
- Version-only package changes verified with unchanged dependency resolution. Final candidate local lockfile, final scan, owner acceptance and explicit publication approval are outstanding. No public repository, release, or image has been created by this preparation.

</details>
