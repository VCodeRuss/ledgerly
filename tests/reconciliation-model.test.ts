import { describe, expect, it } from "vitest";
import { reconciliationStatement, type StatementInput } from "../lib/firefly/reconciliation-model";
import { mapTransaction } from "../lib/firefly/mappers";

type Group = StatementInput["activity"]["groups"][number];
function group(id: string, journals: { id: string; amount: string; type?: string; source?: string; destination?: string; date?: string; currency?: string; reconciled?: boolean | null; foreign?: string }[]): Group {
  return mapTransaction({ type: "transactions", id, attributes: { group_title: "Synthetic statement", transactions: journals.map(j => ({
    transaction_journal_id: j.id, type: j.type ?? "deposit", date: j.date ?? "2025-06-15T12:00:00+08:00", description: "Synthetic entry", amount: j.amount,
    currency_code: j.currency ?? "PHP", source_id: j.source ?? "2", destination_id: j.destination ?? "1", reconciled: j.reconciled === undefined ? false : j.reconciled,
    foreign_amount: j.foreign ?? null, foreign_currency_code: j.foreign ? "USD" : null,
  })) } });
}
function fixture(groups: readonly Group[] = [group("10", [{ id: "20", amount: "100.00" }])], selectedJournalIds: readonly string[] = ["20"], ending = "100", currency = "PHP"): StatementInput {
  const range = { start: "2025-06-01", end: "2025-06-30" };
  return { account: { id: "1", type: "asset", currency: { code: currency, symbol: null, decimalPlaces: 2 } }, range, today: "2026-12-02", statementEndingBalance: ending,
    opening: { accountId: "1", day: "2025-05-31", currencyCode: currency, amount: "0" }, activity: { complete: true, accountId: "1", range, groups }, selectedJournalIds };
}
const expectUnavailable = (input: StatementInput, reason: string) => expect(reconciliationStatement(input)).toEqual({ status: "unavailable", reason, rows: [], selectedMovement: null, calculatedEndingBalance: null, difference: null });
describe("M3.1 read-only reconciliation statement", () => {
  it.each([["100", "exact", "0"], ["110", "difference", "-10"], ["90", "difference", "10"]])("matches native PHP statement %s", (ending, status, difference) => {
    expect(reconciliationStatement(fixture(undefined, undefined, ending))).toMatchObject({ status, difference, calculatedEndingBalance: "100", selectedMovement: "100", currencyCode: "PHP" });
  });
  it("matches native partial split selection without selecting its sibling", () => {
    const g = group("10", [{ id: "20", amount: "60", type: "transfer" }, { id: "21", amount: "40", type: "transfer" }]);
    expect(reconciliationStatement(fixture([g]))).toMatchObject({ status: "difference", difference: "-40", rows: [{ journalId: "20", selected: true }, { journalId: "21", selected: false }] });
    expect(reconciliationStatement(fixture([g], ["20", "21"]))).toMatchObject({ status: "exact", difference: "0" });
  });
  it("matches native USD shortfall without primary-currency conversion", () => {
    expect(reconciliationStatement(fixture([group("10", [{ id: "20", amount: "20", currency: "USD" }])], ["20"], "22", "USD"))).toMatchObject({ currencyCode: "USD", difference: "-2" });
  });
  it("uses exact signed movements and a supplied nonzero opening balance", () => {
    const groups = [group("10", [{ id: "20", amount: "0.1" }]), group("11", [{ id: "21", amount: "0.2", type: "withdrawal", source: "1", destination: "2" }]), group("12", [{ id: "22", amount: "0.3", type: "transfer", source: "1", destination: "2" }])];
    const input = fixture(groups, ["20", "21", "22"], "9007199254740993.12");
    expect(reconciliationStatement({ ...input, opening: { ...input.opening!, amount: "9007199254740993.52" } })).toMatchObject({ status: "exact", selectedMovement: "-0.4", difference: "0" });
  });
  it("retains returned local calendar cutoff including both endpoints", () => {
    const groups = [group("10", [{ id: "20", amount: "1", date: "2025-05-31T23:59:59-05:00" }, { id: "21", amount: "2", date: "2025-06-01T00:00:00+08:00" }, { id: "22", amount: "3", date: "2025-06-30T23:59:59-05:00" }, { id: "23", amount: "4", date: "2025-07-01T00:00:00+08:00" }])];
    expect(reconciliationStatement(fixture(groups, ["21", "22"], "5"))).toMatchObject({ status: "exact", rows: [{ journalId: "21" }, { journalId: "22" }] });
    expectUnavailable(fixture(groups, ["23"]), "invalid-selection");
  });
  it("distinguishes explicit empty selection from unknown balance", () => {
    expect(reconciliationStatement(fixture([], [], "0"))).toMatchObject({ status: "exact", difference: "0", rows: [] });
    expectUnavailable({ ...fixture(), opening: null }, "opening-balance");
  });
  it("rejects partial or wrong-scope activity", () => {
    const input = fixture();
    expectUnavailable({ ...input, activity: { ...input.activity, complete: false } }, "incomplete-activity");
    expectUnavailable({ ...input, activity: { ...input.activity, accountId: "9" } }, "incomplete-activity");
    expectUnavailable({ ...input, activity: { ...input.activity, range: { ...input.range, end: "2025-06-29" } } }, "incomplete-activity");
  });
  it("rejects wrong opening day, currency, account or unknown amount", () => {
    const input = fixture();
    for (const opening of [{ ...input.opening!, day: "2025-06-01" }, { ...input.opening!, currencyCode: "EUR" }, { ...input.opening!, accountId: "9" }, { ...input.opening!, amount: null }]) expectUnavailable({ ...input, opening }, "opening-balance");
  });
  it("rejects malformed and reversed dates and malformed statement amount", () => {
    const input = fixture();
    for (const range of [{ start: "2025-02-30", end: "2025-06-30" }, { start: "2025-06-30", end: "2025-06-01" }]) expectUnavailable({ ...input, range }, "statement-input");
    expectUnavailable({ ...input, statementEndingBalance: "1e3" }, "statement-input");
    expectUnavailable({ ...input, account: { ...input.account, type: "liabilities" } }, "statement-input");
  });
  it("rejects duplicate group and journal identities instead of silently merging", () => {
    const g = group("10", [{ id: "20", amount: "100" }]);
    expectUnavailable(fixture([g, g]), "ambiguous-identity");
    expectUnavailable(fixture([g, { ...g, id: "11" }]), "ambiguous-identity");
    expectUnavailable(fixture([{ ...g, splits: [{ ...g.splits[0], journalId: null }] }]), "ambiguous-identity");
  });
  it("rejects duplicate, unknown and unrelated selections", () => {
    expectUnavailable(fixture(undefined, ["20", "20"]), "invalid-selection");
    expectUnavailable(fixture(undefined, ["99"]), "invalid-selection");
    expectUnavailable(fixture([group("10", [{ id: "20", amount: "100", destination: "3" }])]), "invalid-selection");
  });
  it.each([{ reconciled: true }, { reconciled: null }, { type: "reconciliation" }, { type: "opening balance" }, { currency: "USD" }, { foreign: "2" }])("fails closed for unverified in-range journal %j", extra => {
    expectUnavailable(fixture([group("10", [{ id: "20", amount: "100", ...extra }])], []), "unsupported-journal");
  });
  it("rejects negative magnitudes and contradictory direction", () => {
    expectUnavailable(fixture([group("10", [{ id: "20", amount: "-100" }])]), "invalid-journal");
    expectUnavailable(fixture([group("10", [{ id: "20", amount: "100", type: "withdrawal" }])]), "invalid-journal");
    expectUnavailable(fixture([group("10", [{ id: "20", amount: "100", source: "1" }])]), "invalid-journal");
  });
});
