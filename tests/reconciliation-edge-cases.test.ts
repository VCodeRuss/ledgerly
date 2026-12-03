import { describe, expect, it } from "vitest";
import fixture from "./fixtures/reconciliation-flag-group.json";
import { planReconciliationFlag, type FlagAssociationEvidence } from "../lib/firefly/reconciliation-flag-plan";
import { reconciliationTestScope, reconciliationUndoDigest } from "../lib/firefly/reconciliation-test-gate";
import { validFlagRequest } from "../lib/firefly/reconciliation-preflight";
import { validatedProxyBody } from "../lib/firefly/proxy-input";

const associations = (): FlagAssociationEvidence => ({ groupId: "31", goalEvents: { complete: true, ids: [] }, journalLinks: ["11", "12"].map(journalId => ({ journalId, complete: true, ids: [] })) });
const scope = { DEMO: "0", LEDGERLY_RECONCILIATION_DISPOSABLE: "1", LEDGERLY_RECONCILIATION_ACCOUNT: "22", LEDGERLY_RECONCILIATION_GROUP: "31", LEDGERLY_RECONCILIATION_JOURNAL: "11", LEDGERLY_RECONCILIATION_USER: "1", LEDGERLY_RECONCILIATION_JOURNAL_DIR: "/synthetic", LEDGERLY_RECONCILIATION_FIXTURE_PREFIX: "Parity M32 abcdef123456 ", LEDGERLY_RECONCILIATION_UNDO_DISPOSABLE: "1", LEDGERLY_RECONCILIATION_APPLY_SHA256: "a".repeat(64) };
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).buffer as ArrayBuffer;

describe("M3.4 restricted reconciliation boundaries", () => {
  it("retains the proven positive control but rejects unverified shapes in either journal", () => {
    expect(planReconciliationFlag(fixture, fixture, "11", associations()).status).toBe("candidate");
    const variants = [{ type: "opening balance" }, { type: "reconciliation" }, { type: "deposit" }, { type: "withdrawal" }, { currency_code: "USD" }, { foreign_amount: "2", foreign_currency_code: "USD" }, { reconciled: true }, { has_attachments: true }, { tags: ["synthetic"] }, { budget_id: "9" }, { source_type: "Loan" }];
    for (const patch of variants) for (const index of [0, 1]) {
      const changed = structuredClone(fixture);
      Object.assign(changed.attributes.transactions[index], patch);
      expect(planReconciliationFlag(changed, changed, "11", associations()).status).toBe("blocked");
    }
  });
  it("rejects missing or extra journals, reordered rows and different local date representations", () => {
    const single = structuredClone(fixture); single.attributes.transactions.pop();
    const triple = structuredClone(fixture); triple.attributes.transactions.push({ ...triple.attributes.transactions[0], transaction_journal_id: "13", order: 2 });
    const reordered = structuredClone(fixture); reordered.attributes.transactions.reverse();
    const offset = structuredClone(fixture); offset.attributes.transactions[1].date = "2025-06-15T04:00:00Z";
    for (const changed of [single, triple, reordered, offset]) expect(planReconciliationFlag(changed, changed, "11", associations()).status).toBe("blocked");
  });
  it("requires complete empty goal events and links for both journals", () => {
    const linked = associations(); linked.journalLinks = [{ journalId: "11", complete: true, ids: [] }, { journalId: "12", complete: true, ids: ["9"] }];
    const missing = associations(); missing.journalLinks = [{ journalId: "11", complete: true, ids: [] }];
    const goal = { ...associations(), goalEvents: { complete: true, ids: ["9"] } };
    const unknown = { ...associations(), goalEvents: { complete: false, ids: [] } };
    for (const evidence of [linked, missing, goal, unknown]) expect(planReconciliationFlag(fixture, fixture, "11", evidence).status).toBe("blocked");
  });
  it("blocks demo, wrong origin backend, missing approval and malformed scope", () => {
    const base = "http://localhost:18080";
    expect(reconciliationTestScope(scope, base)?.journal).toBe("11");
    for (const env of [{ ...scope, DEMO: "1" }, { ...scope, LEDGERLY_RECONCILIATION_DISPOSABLE: "0" }, { ...scope, LEDGERLY_RECONCILIATION_JOURNAL: "0" }, { ...scope, LEDGERLY_RECONCILIATION_FIXTURE_PREFIX: "Personal" }]) expect(reconciliationTestScope(env, base)).toBe(null);
    for (const url of ["http://127.0.0.1:18080", "http://localhost:8080", "https://example.invalid"]) expect(reconciliationTestScope(scope, url)).toBe(null);
    expect(reconciliationUndoDigest(scope)).toBe("a".repeat(64));
    expect(reconciliationUndoDigest({ ...scope, LEDGERLY_RECONCILIATION_UNDO_DISPOSABLE: "0" })).toBe(null);
    expect(reconciliationUndoDigest({ ...scope, LEDGERLY_RECONCILIATION_APPLY_SHA256: "bad" })).toBe(null);
  });
  it("ordinary proxy permits ordinary metadata but not setting or clearing a reconciliation flag", () => {
    const ordinary = { apply_rules: false, fire_webhooks: false, transactions: [{ transaction_journal_id: "11", description: "Synthetic" }] };
    expect(validatedProxyBody(["transactions", "31"], "PUT", bytes(ordinary)).ok).toBe(true);
    for (const reconciled of [true, false]) expect(validatedProxyBody(["transactions", "31"], "PUT", bytes({ ...ordinary, transactions: [{ ...ordinary.transactions[0], reconciled }] })).ok).toBe(false);
    const create = { apply_rules: false, fire_webhooks: false, error_if_duplicate_hash: true, transactions: [{ type: "deposit", date: "2025-06-15", amount: "10", description: "Synthetic", currency_code: "PHP", source_id: "21", destination_id: "22", reconciled: false }] };
    expect(validatedProxyBody(["transactions"], "POST", bytes(create)).ok).toBe(true);
    expect(validatedProxyBody(["transactions"], "POST", bytes({ ...create, transactions: [{ ...create.transactions[0], reconciled: true }] })).ok).toBe(false);
    expect(validatedProxyBody(["transactions"], "POST", bytes({ ...create, transactions: [{ ...create.transactions[0], type: "reconciliation" }] })).ok).toBe(false);
  });
  it("requires a closed multi-day statement and one selected journal for writes", () => {
    const request = { accountId: "22", selectedJournalIds: ["11"], statementEndingBalance: "60", range: { start: "2025-06-01", end: "2025-06-30" }, today: "2026-12-02" };
    expect(validFlagRequest(request)).toBe(true);
    for (const range of [{ start: "2025-06-30", end: "2025-06-30" }, { start: "2025-06-01", end: request.today }, { start: "2025-02-30", end: "2025-06-30" }]) expect(validFlagRequest({ ...request, range })).toBe(false);
    expect(validFlagRequest({ ...request, selectedJournalIds: ["11", "12"] })).toBe(false);
    expect(validFlagRequest({ ...request, statementEndingBalance: "60.001" })).toBe(false);
  });
});
