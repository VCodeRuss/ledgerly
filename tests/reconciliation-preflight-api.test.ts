import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadReconciliationStatement } from "../lib/firefly/reconciliation-api";
import { prepareFlagReview, revalidateFlagReview } from "../lib/firefly/reconciliation-preflight-api";
import type { FlagRequest } from "../lib/firefly/reconciliation-preflight";
import fixture from "./fixtures/reconciliation-flag-group.json";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../lib/firefly/client", () => ({ createFireflyClient: () => ({ GET: get }) }));
const range = { start: "2025-06-01", end: "2025-06-30" };
const today = "2026-12-02";
const request = (): FlagRequest => ({ accountId: "22", range, today, statementEndingBalance: "60.00", selectedJournalIds: ["11"] });
type Row = Record<string, unknown>;
type Group = { id: string; attributes: { transactions: Row[]; group_title: string; [key: string]: unknown } };
let group: Group, detail: Group, source: Row, destination: Row, opening: string, closing: string, goals: Row[], links: Record<string, Row[]>, failure: string | null, incomplete: boolean;
let afterDetail: (() => void) | undefined;
const response = (data: unknown, status = 200) => ({ data: status === 200 ? structuredClone(data) : undefined, response: new Response(null, { status }) });
const page = (rows: unknown[], total = rows.length) => response({ data: rows, meta: { pagination: { total, count: rows.length, per_page: 50, current_page: 1, total_pages: Math.ceil(total / 50) } } });
const groupResource = (value: Group) => ({ type: "transactions", ...value });
const account = (name: string): Row => ({ name, type: "asset", active: true, account_role: "defaultAsset", object_has_currency_setting: true, currency_id: "42", currency_code: "PHP", currency_symbol: "₱", currency_decimal_places: 2, primary_currency_code: "EUR", primary_currency_symbol: "€", primary_currency_decimal_places: 2, current_balance: "100", current_balance_date: "2025-06-30T23:59:59+08:00" });
beforeEach(() => {
  group = structuredClone(fixture); detail = structuredClone(fixture);
  source = account("Synthetic source"); destination = account("Synthetic destination"); opening = "0"; closing = "100";
  goals = []; links = { "11": [], "12": [] }; failure = null; incomplete = false; afterDetail = undefined;
  get.mockReset();
  get.mockImplementation(async (path: string, options: { params: { path: { id: string }; query?: { date?: string; page?: number; type?: string } }; signal?: AbortSignal }) => {
    options.signal?.throwIfAborted();
    const id = options.params.path.id, query = options.params.query;
    if (path === failure) return response(undefined, 503);
    if (path === "/v1/accounts/{id}") {
      if (!["21", "22"].includes(id)) throw new Error("unexpected account");
      const day = query?.date;
      return response({ data: { type: "accounts", id, attributes: { ...(id === "21" ? source : destination), ...(day ? { current_balance: day === "2025-05-31" ? opening : closing, current_balance_date: `${day}T23:59:59+08:00` } : {}) } } });
    }
    if (path === "/v1/accounts/{id}/transactions") {
      if (id !== "22" || query?.type !== "all" || query?.page !== 1) throw new Error("unexpected activity scope");
      return page([groupResource(group)], group.attributes.transactions.length);
    }
    if (path === "/v1/transactions/{id}") {
      if (id !== "31") throw new Error("unexpected group");
      const answer = response({ data: groupResource(detail) });
      afterDetail?.(); return answer;
    }
    if (path === "/v1/transactions/{id}/piggy-bank-events") {
      if (id !== "31") throw new Error("unexpected goal group");
      return page(goals, incomplete ? 1 : goals.length);
    }
    if (path === "/v1/transaction-journals/{id}/links") {
      if (!Object.hasOwn(links, id)) throw new Error("unexpected journal");
      return page(links[id]);
    }
    throw new Error("unexpected endpoint");
  });
});
const preview = () => loadReconciliationStatement("22", range, today);
async function ready() {
  const result = await prepareFlagReview(await preview(), request());
  if (result.status !== "review") throw new Error(`expected review, received ${result.reason}`);
  return result;
}
describe("M3.2b fresh-state read-only candidate", () => {
  it("recalculates exact partial selection and revalidates full detail without any writes", async () => {
    const prepared = await ready();
    expect(prepared.candidate.body.transactions?.map(s => [s.transaction_journal_id, s.amount, s.reconciled])).toEqual([["11", "60.000000000000", true], ["12", "40.000000000000", false]]);
    expect(prepared.candidate.body).toMatchObject({ group_title: fixture.attributes.group_title, apply_rules: false, fire_webhooks: false });
    expect(await revalidateFlagReview(prepared.review)).toEqual(prepared.candidate);
    expect(get.mock.calls.filter(([p]) => p === "/v1/transaction-journals/{id}/links").map(([, o]) => o.params.path.id)).toEqual(["11", "12", "11", "12"]);
    expect(get.mock.calls.filter(([p]) => p === "/v1/accounts/{id}/transactions").every(([, o]) => o.params.query.type === "all")).toBe(true);
  });
  it("nonzero difference blocks before any new read", async () => { const prior = await preview(); get.mockClear(); expect(await prepareFlagReview(prior, { ...request(), statementEndingBalance: "100" })).toEqual({ status: "blocked", reason: "difference" }); expect(get).not.toHaveBeenCalled(); });
  it("empty selection, both selected, single-day and today ranges stay excluded", async () => { const prior = await preview(); for (const change of [{ selectedJournalIds: [] }, { selectedJournalIds: ["11", "12"] }, { range: { start: range.end, end: range.end } }, { range: { start: range.start, end: today } }]) expect(await prepareFlagReview(prior, { ...request(), ...change })).toEqual({ status: "blocked", reason: "invalid-request" }); });
  it("blocks nonzero opening even with an exact statement", async () => { opening = "10"; closing = "110"; expect(await prepareFlagReview(await preview(), { ...request(), statementEndingBalance: "70" })).toEqual({ status: "blocked", reason: "unsupported-statement" }); });
  it("detects existing correction in complete account all activity", async () => { const prior = await preview(); group.attributes.transactions[1].type = "reconciliation"; expect(await prepareFlagReview(prior, request())).toEqual({ status: "blocked", reason: "existing-correction" }); });
  it("detects sibling change even when the selected amount still matches", async () => { const prior = await preview(); group.attributes.transactions[1].amount = "41"; closing = "101"; expect(await prepareFlagReview(prior, request())).toEqual({ status: "blocked", reason: "stale-statement" }); });
  it("detects raw group detail differing from mapped list", async () => { const prior = await preview(); detail.attributes.transactions[1].notes = "changed"; expect(await prepareFlagReview(prior, request())).toEqual({ status: "blocked", reason: "stale-detail" }); });
  it("blocks goal events and links on either journal", async () => { const prior = await preview(); goals = [{ id: "5" }]; expect(await prepareFlagReview(prior, request())).toEqual({ status: "blocked", reason: "unverified-associations" }); goals = []; for (const id of ["11", "12"]) { links[id] = [{ id: "8" }]; expect(await prepareFlagReview(prior, request())).toEqual({ status: "blocked", reason: "unverified-associations" }); links[id] = []; } });
  it("does not infer an empty association list from incomplete metadata or failed read", async () => { const prior = await preview(); incomplete = true; expect(await prepareFlagReview(prior, request())).toEqual({ status: "blocked", reason: "read-incomplete" }); incomplete = false; failure = "/v1/transaction-journals/{id}/links"; expect(await prepareFlagReview(prior, request())).toEqual({ status: "blocked", reason: "read-incomplete" }); });
  it("checks actual native currency ID and active asset identity of both endpoints", async () => { const prior = await preview(); for (const change of [{ active: false }, { type: "expense" }, { currency_id: "43" }, { currency_code: "USD" }, { object_has_currency_setting: false }]) { source = { ...account("Synthetic source"), ...change }; expect(await prepareFlagReview(prior, request())).toEqual({ status: "blocked", reason: "unsupported-endpoint" }); } });
  it("catches change in raw-only metadata between the two detail reads", async () => { const prior = await preview(); afterDetail = () => { detail.attributes.updated_at = "2025-06-16T12:00:00+08:00"; }; expect(await prepareFlagReview(prior, request())).toEqual({ status: "blocked", reason: "stale-detail" }); });
  it("revalidation detects new raw-only timestamp, account change or newly linked journal", async () => { const { review } = await ready(); detail.attributes.updated_at = "2025-06-16T12:00:00+08:00"; expect(await revalidateFlagReview(review)).toEqual({ status: "blocked", reason: "stale-detail" }); detail = structuredClone(fixture); source.notes = "changed"; expect(await revalidateFlagReview(review)).toEqual({ status: "blocked", reason: "stale-detail" }); source = account("Synthetic source"); links["12"] = [{ id: "9" }]; expect(await revalidateFlagReview(review)).toEqual({ status: "blocked", reason: "unverified-associations" }); });
  it("revalidation reads authoritative state rather than trusting candidate body", async () => { const prepared = await ready(); prepared.candidate.body.transactions![0].amount = "999"; expect(await revalidateFlagReview(prepared.review)).toMatchObject({ status: "candidate", body: { transactions: [{ amount: "60.000000000000" }, { amount: "40.000000000000" }] } }); });
  it("propagates an aborted read instead of returning an eligible review", async () => { const prior = await preview(); const c = new AbortController(); c.abort(); await expect(prepareFlagReview(prior, request(), c.signal)).rejects.toMatchObject({ name: "AbortError" }); });
});

it("revalidates a review after undated endpoint timestamps advance, but rejects balance and metadata drift", async () => {
  const prepared = await ready();
  source.current_balance_date = "2026-12-02T21:48:49+08:00";
  destination.current_balance_date = "2026-12-02T21:48:50+08:00";
  expect(await revalidateFlagReview(prepared.review)).toEqual(prepared.candidate);
  source.current_balance = "101";
  expect(await revalidateFlagReview(prepared.review)).toEqual({ status: "blocked", reason: "stale-detail" });
  source.current_balance = "100";
  destination.notes = "changed";
  expect(await revalidateFlagReview(prepared.review)).toEqual({ status: "blocked", reason: "stale-detail" });
});
