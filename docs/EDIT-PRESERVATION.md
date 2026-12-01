# P3 edit preservation

Keep resource-specific builders. Do not treat every Firefly PUT as a generic merge patch. Required fields, identity lists, omitted fields and explicit nulls differ.

| Resource | Current invariant | Evidence / open work |
| --- | --- | --- |
| Accounts | Preserve required name/active/include-net-worth; order is a separate workflow; no opening or direction rewrite | Existing M1 account contract and browser checks; no new live run. Native order renumbering is not proof of relative reorder. |
| Transactions | All original journal IDs must be valid and unique; unchanged fields omitted, explicit clear represented as null; existing stale-edit check | P3 wire tests and guarded split read-back probe. Full metadata, special types and FX behavior remain M2 tasks. |
| Subscriptions | Required name and current form fields retained; no currency update; compare persisted fields before save, exclude forecast fields | P3 tests and fixture stale-write scenario. Live list/detail consistency and update contract need confirmation. |
| Recurring | All original template IDs required and unique; no guessed active/apply-rules flags; compare mapped definition, not generated occurrences; category clearing remains linked out | P3 wire tests; live recurrence contracts deferred to M5.2. |
| Rules | Preserve unsupported logic, required active/stop flags; existing stale-edit guard | P3 wire test; full catalogue and live validation deferred to M5.7. |

Snapshot checks are best-effort; they cannot make a multi-client read/write sequence atomic, nor detect changes in unmodeled metadata. Do not retry an unconfirmed write automatically. Test explicit clears separately from omitted fields. `assertPreserved` compares selected raw fields exactly and distinguishes missing and null; it does not assert equivalence of backend-normalized decimal strings or dates. A mismatch is evidence to inspect, not grounds to override backend behavior.

## Local verification

- `node --test scripts/edit-preservation.test.mjs integration/edit-preservation-contract.test.mjs`
- `npm run check:parity`
- `npm run --prefix e2e test -- --grep "edit preservation|expense create|subscription definition"` (also builds and runs unit suite).
- Existing M1 account checks establish the prior ordering behavior; do not claim new live evidence from those historical results.

## Disposable backend only

Run `node integration/harness.mjs edit-preservation` against the already running seeded M0.3 harness. Uses the existing local hidden PAT prompt and Docker identity/version/ownership gates. Creates two isolated synthetic accounts, one split transaction, one inactive bill; writes only to created IDs, retains them for inspection, no deletion or reset. Four assertions: unrelated metadata after description edit, explicit notes clearing, rejected invalid amount preserving fields, subscription rename. The original fixture is checked before and after even on failure. No credentials are requested in chat. Not a comprehensive contract test; recurrence and rule live verification remains open. If a probe fails, stop and report it; do not retry against personal data.
