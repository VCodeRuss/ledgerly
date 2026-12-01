# Maintaining the parity ledger (P4)

This development-only inventory is based on the supplied post-M1 Ledgerly v1.1.0 archive and the vendored Firefly III 6.7.8 OpenAPI schema. It grants no API permission and does not change production behavior. `parity-ledger.json` is the editable source of truth; `PARITY-LEDGER.md` is a generated readable view. Do not edit the generated view directly.

## Checks

From the repo root with the existing locked dependencies installed:

```powershell
npm run test:parity
npm run check:parity
node integration/proxy-surface-audit.mjs
```

After intentional ledger edits, use `npm run check:parity -- --write`, then `npm run check:parity` again. The regular gate checks the complete vendored inventory, exact route mapping, policy documentation, the two direct connection calls, evidence paths, capability references and generated-view freshness. It checks the exported reviewed policy array via TypeScript AST, not the implementation of authorization itself; the separate existing proxy-surface audit and pinned Vitest tests check runtime behavior. Future server-only calls outside `connection.ts` require extending the explicit checker and ledger deliberately. The six current policy aliases are explicitly enumerated; none widens proxy access.

`npm run check:parity -- --final` is a separate completion gate. It is expected to fail now. A complete operation inventory does not prove a complete native capability inventory or tested functionality. The script checks recorded metadata, not the truth of a live observation or owner decision; reviewers must verify evidence before closing rows.

## Status and evidence

- Keep pending rows pending until the actual feature and contract are verified. Existing M1 capabilities classified Implemented rely on maintainer-reported evidence, not new live tests. Operation-level statuses are deliberately conservative; broad routes may cover more fields than the current UI. A route being allowed does not make it Implemented.
- For any new or changed API operation, use the pinned disposable integration harness and record actual contract results, exact source/test paths, scope decision and remaining work. Record linked-out, impossible and excluded dispositions only after verification and/or owner decision, using `decision` metadata. A route may be classified without ever allowing it through the proxy.
- Record and update capability IDs separately from operations; capability groupings are a seed, not a complete inventory of every field or action. Split them into finer rows as evidence is gathered. Add missing rows discovered in the native UI. B1–B3 are beyond native parity and are tracked in the roadmap rather than counted as native capabilities.
- For new schema versions, compare upstream bytes (normalize only newline differences when diagnosing, not silently), inspect added, removed and changed operations, update the ledger, and re-probe changed contracts. Do not regenerate permissions from schema additions. The generated 145-operation selection is intentionally filtered, not the full schema inventory.

## Outstanding P4 evidence

- Exact Windows working tree / Git HEAD and upstream tag comparison are not established by the supplied archive alone. The M0 Gap Register was not supplied. The vendored schema was not changed. The archive's schema hash may differ from the earlier provenance note; diagnose line endings before inferring substantive schema changes.
- Native UI walk has not been performed in this environment. Use only the pinned disposable Firefly instance with synthetic data. Walk each menu and relevant detail/form/action: dashboard/reports, accounts and liabilities, transactions and reconciliation, budgets, subscriptions, goals, tags/categories, recurring, rules, currency/rates, preferences, administration and data features. Record the visible capability, native page/action, available fields, role restrictions and relevant API IDs; inspect destructive actions without executing them. Add/update capability rows and mark `nativeUI` with the observation. Do not set `nativeInventoryComplete` until that walk is recorded. No need to reopen M1 feature work without concrete evidence of a gap.
- Carry-over C6 limitations are seeded in the capability backlog; C3 probes and C5 production performance baseline remain pending. The checker is offline; no credentials, Firefly instance, Playwright additions, UI changes or dependencies are required for its own tests. Run standard project regression checks locally per the roadmap.
