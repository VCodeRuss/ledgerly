# M2.2 — Transaction references and additional dates: contract discovery

Status: implementation delivered following live contract verification; full application acceptance pending. The owner-approved Revision 3.1 requires live verification of new request fields before enabling them.

## Static evidence

The vendored `lib/firefly/generated/firefly-v6.7.8.yaml` declares the following optional nullable properties in each of `TransactionSplit`, `TransactionSplitStore` and `TransactionSplitUpdate`:

- Text: `notes`, `internal_reference`, `external_id`, `external_url`.
- Date-time strings: `interest_date`, `book_date`, `process_date`, `due_date`, `payment_date`, `invoice_date`.

The current `lib/firefly/mappers/index.ts`, `transaction-editor-model.ts`, and `proxy-input.ts` support notes but not the other nine metadata fields. The existing editor sends a journal-specific patch and already omits unchanged notes. Preserve this architecture. Schema presence does not establish server behavior, null clearing, maximum lengths, uniqueness or date normalization. Do not treat reference IDs as idempotency keys.

## Run the probe

From the repository root, with Docker Desktop running:

```powershell
node --test integration/transaction-references-contract.test.mjs
node integration/harness.mjs transaction-references
```

If the recorded disposable container is stopped, run `node integration/harness.mjs up` first. Use only the hidden local disposable-token prompt. The command uses the existing pinned version, local Docker context, ownership, port binding, synthetic identity and fixture checks. It creates four uniquely named synthetic accounts and up to three transaction groups (four splits), and retains those records in the disposable instance for inspection. It does not delete, reset or reseed any environment, or call external URLs. Rules and webhooks are disabled for all transaction writes. No personal data or tokens should be supplied in chat.

The Markdown report appears at `integration/.local/transaction-references-<nonce>.md`. Send only this generated synthetic report for review. It records HTTP status and selected read-back fields, not response headers or credentials. A normal successful run checks 103 requested field observations, including one unrelated-description edit per type; it is not an assertion that all fields are supported. A combined create or replacement rejection needs a narrower follow-up probe before implementing affected fields. Rejected clears are recorded individually. Silently ignored values, omitted fields and normalized dates are distinguished. Any unexpected change to selected unrelated metadata, journal IDs, core financial fields or a sibling stops further writes. Existing M0.3 fixture is rechecked in the harness finally block. A nonzero exit can reflect unsupported fields or incomplete evidence.

## Next implementation decision

Review the actual report before enabling new fields. For supported fields, add an optional disclosure in the existing editor (no redesign), preserve exact untouched timestamps and omitted-versus-null semantics, and enable only verified create/update payloads in the P6 input policy. External URLs must be treated as text or restricted safe http(s) links; never fetch them automatically. Keep reconciled/special/unsupported liability restrictions from M2.4. Add focused mapper, payload, proxy and Playwright tests, and real read-back verification. Missing or unsupported fields remain documented, not silently emulated. Native UI comparison remains pending. This is the discovery portion of M2.2, not completion.

## First live observation and corrected probe (1 December 2026)

The report `transaction-references-f4fa3c6a3a.md` recorded 103 observations, 12 rejected split withdrawal updates (HTTP 422), all ten fields round-tripped on creation across four splits, and successful replacement and individual null clears for the single-split deposit and transfer. Selected unrelated values were preserved; the M0.3 fixture check passed. The original probe omitted `group_title` on split updates, unlike the production editor and P3 probe. This is a candidate explanation, not a confirmed backend cause. The corrected probe preserves the title and original read-back journal ordering and reports only bounded validation field keys, not arbitrary error messages or headers. The corrected probe was subsequently run by the owner; see the results below.


## Corrected live observations (1 December 2026)

Owner-supplied synthetic report `transaction-references-f863437455.md`: 103 field observations (73 exact, 30 cleared), 36 successful update requests, zero rejected requests, and preservation confirmed for each update. The M0.3 fixture check passed. Corrected split updates preserve group title and journal order. Tested types: two-split withdrawal, single deposit, single transfer. Additional timestamps round-tripped exactly in the tested +08:00 environment. These are direct disposable API results, not a production Ledgerly browser test. Other timezones and native UI comparison remain unverified. Maximum reference lengths and uniqueness are not established.

## Implementation

- The existing editor exposes per-split References (internal reference, external ID, external URL) and Additional dates (interest, book, process, due, payment, invoice). Existing tags and notes remain separate. No changes to the base transaction date, type, monetary values, split identity, or existing protected-entry policies. The same editor supports ordinary expense, income and transfer creation/editing.
- Blank new optional fields are omitted; editing to blank emits explicit null for that field only. Untouched values are omitted, preserving original timestamp and offset even if the browser displays just the calendar day. New or changed dates use the existing editor's browser-local noon with explicit offset convention, not UTC conversion. Unparseable historical date strings are preserved on unrelated edits; only valid calendar input can replace them. Legacy non-HTTP URLs remain plain text and are not revalidated unless changed. New or changed URLs must be absolute HTTP(S), without credentials or whitespace. No link fetching, navigation, or automatic preview.
- The mapper now retains references in its transaction split, so the existing stale-edit preflight detects reference changes as well. The proxy permits only the nine verified keys alongside existing notes; rejects unsupported fields, non-string reference values, malformed dates and unsafe URLs. Route allowlist unchanged; Firefly owns record-level validation. Rules and webhooks retain existing editor behavior; the live contract probe disabled them, so their effects are not asserted.
- No additional dependencies, CSS, or network requests for rendering reference fields. Do not use external ID or internal reference as an idempotency key without separate uniqueness evidence.

Verification: `node --test scripts/transaction-references.test.mjs scripts/proxy-input.test.mjs`; `npx vitest run tests/transaction-references.test.ts`; `npm run check:parity`; `node integration/proxy-surface-audit.mjs`; `npm run --prefix e2e test -- --grep "transaction references|expense create|income and split expense"`. Model and application tests require installed project dependencies. The browser test checks create, reopen, unchanged values on an amount edit, invalid URL rejection without a write, and explicit clearing. The backend probe is already complete for the tested cases; repeat only if contract behavior changes or new evidence is needed. Complete native UI and application acceptance remain pending.
