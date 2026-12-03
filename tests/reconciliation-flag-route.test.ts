import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { shiftDay } from "../lib/firefly/calendar-date";
import fixture from "./fixtures/reconciliation-flag-group.json";
import { POST } from "../app/api/reconciliation/flag/route";
const mock = vi.hoisted(() => ({ credentials: vi.fn(), identity: vi.fn(), load: vi.fn(), prepare: vi.fn(), revalidate: vi.fn(), observe: vi.fn(), put: vi.fn() }));
vi.mock("../lib/firefly/session", () => ({ credentials: mock.credentials }));
vi.mock("../lib/firefly/connection", () => ({ validateConnection: mock.identity }));
vi.mock("openapi-fetch", () => ({ default: () => ({ PUT: mock.put }) }));
vi.mock("../lib/firefly/reconciliation-api", () => ({ loadReconciliationStatement: mock.load }));
vi.mock("../lib/firefly/reconciliation-preflight-api", () => ({ prepareFlagReview: mock.prepare, revalidateFlagReview: mock.revalidate, observeFlagReview: mock.observe }));
const prefix = "Parity M32 abcdef123456 ";
const origin = "http://localhost:3000";
let directory: string;
function state() {
  const detail = structuredClone(fixture);
  detail.attributes.group_title = `${prefix}split`;
  const today = shiftDay(new Date().toISOString().slice(0, 10), -1);
  const range = { start: "2025-06-01", end: "2025-06-30" };
  const request = { accountId: "22", range, today, selectedJournalIds: ["11"], statementEndingBalance: "60.00" };
  const statement = { account: { id: "22", name: `${prefix}destination`, type: "asset", active: true, role: "defaultAsset", currency: { code: "PHP", decimalPlaces: 2 } }, range, today, opening: { amount: "0" }, activity: { complete: true, groups: [{ id: "31", splits: [{ journalId: "11", amount: "60", reconciled: false }, { journalId: "12", amount: "40", reconciled: false }] }] } };
  const endpoints = [{ id: "21", attributes: { name: `${prefix}source` } }, { id: "22", attributes: { name: `${prefix}destination` } }];
  const associations = { groupId: "31", goalEvents: { complete: true, ids: [] }, journalLinks: [] };
  const review = { request, statement, detail, endpoints, associations };
  const before = { statement, detail, endpoints, associations, dated: [{ id: "22", amount: "100", date: range.end }] };
  const candidate = { status: "candidate", groupId: "31", journalId: "11", body: { group_title: detail.attributes.group_title, apply_rules: false, fire_webhooks: false, transactions: [{ transaction_journal_id: "11", amount: "60", description: "first", date: "2025-06-15", reconciled: true }, { transaction_journal_id: "12", amount: "40", description: "second", date: "2025-06-15", reconciled: false }] } };
  const after = structuredClone(before);
  after.detail.attributes.transactions[0].reconciled = true;
  after.statement.activity.groups[0].splits[0].reconciled = true;
  return { request, statement, review, before, after, candidate };
}
async function call(input: Record<string, unknown>, requestOrigin = origin) {
  return POST(new Request(`${origin}/api/reconciliation/flag`, { method: "POST", headers: { Host: "localhost:3000", Origin: requestOrigin, "Content-Type": "application/json" }, body: JSON.stringify({ accountId: "22", ...input }) }));
}
async function review(s = state()) { const response = await call({ action: "review", request: s.request, preview: s.statement }); const result = await response.json(); expect(result.status).toBe("review"); return result.reviewId as string; }
beforeEach(async () => {
  vi.resetAllMocks();
  directory = await mkdtemp(join(tmpdir(), "ledgerly-route-"));
  for (const [key, value] of Object.entries({ DEMO: "0", FIREFLY_URL: "http://localhost:18080", LEDGERLY_ORIGIN: origin, LEDGERLY_SESSION_SECRET: "a".repeat(64), LEDGERLY_RECONCILIATION_DISPOSABLE: "1", LEDGERLY_RECONCILIATION_ACCOUNT: "22", LEDGERLY_RECONCILIATION_GROUP: "31", LEDGERLY_RECONCILIATION_JOURNAL: "11", LEDGERLY_RECONCILIATION_USER: "1", LEDGERLY_RECONCILIATION_JOURNAL_DIR: directory, LEDGERLY_RECONCILIATION_FIXTURE_PREFIX: prefix })) vi.stubEnv(key, value);
  mock.credentials.mockResolvedValue({ base: "http://localhost:18080", token: "synthetic-token" });
  mock.identity.mockResolvedValue({ version: "6.7.8", userId: "1" });
  const s = state(); mock.load.mockResolvedValue(s.statement); mock.prepare.mockResolvedValue({ status: "review", review: s.review, candidate: s.candidate }); mock.revalidate.mockResolvedValue(s.candidate); mock.observe.mockResolvedValueOnce(s.before).mockResolvedValue(s.after); mock.put.mockResolvedValue({ response: new Response(null, { status: 200 }) });
});
afterEach(async () => { vi.unstubAllEnvs(); await rm(directory, { recursive: true, force: true }); });
describe("disposable-only flag route (all backend ports mocked)", () => {
  it("rejects default-disabled and cross-origin requests before credentials or writes", async () => { vi.stubEnv("LEDGERLY_RECONCILIATION_DISPOSABLE", "0"); expect((await call({ action: "recover" })).status).toBe(404); expect((await call({ action: "recover" }, "https://example.com")).status).toBe(403); expect(mock.credentials).not.toHaveBeenCalled(); expect(mock.put).not.toHaveBeenCalled(); });
  it("rejects wrong identity, account and journal", async () => { mock.identity.mockResolvedValue({ version: "6.7.8", userId: "2" }); expect((await call({ action: "recover" })).status).toBe(403); mock.identity.mockResolvedValue({ version: "6.7.8", userId: "1" }); expect((await call({ action: "recover", accountId: "23" })).status).toBe(400); const s = state(); expect(await (await call({ action: "review", request: { ...s.request, selectedJournalIds: ["12"] }, preview: s.statement })).json()).toEqual({ status: "not-submitted" }); expect(mock.put).not.toHaveBeenCalled(); });
  it("rejects client-supplied candidate and wrong review identity", async () => { expect((await call({ action: "confirm", reviewId: "fabricated", confirmed: true, candidate: state().candidate })).status).toBe(200); expect(mock.put).not.toHaveBeenCalled(); });
  it("uses server review, requires confirmation, sends only the fresh candidate and blocks a second submit", async () => { const id = await review(); expect(mock.put).not.toHaveBeenCalled(); expect((await call({ action: "confirm", reviewId: id, confirmed: false })).status).toBe(400); expect(await (await call({ action: "confirm", reviewId: id, confirmed: true, body: { amount: "999" } })).json()).toEqual({ status: "applied" }); expect(mock.put).toHaveBeenCalledExactlyOnceWith("/v1/transactions/{id}", { params: { path: { id: "31" } }, body: state().candidate.body }); const journal = await readFile(join(directory, "flag-31.json"), "utf8"); expect(journal).not.toContain("synthetic-token"); expect(await (await call({ action: "confirm", reviewId: id, confirmed: true })).json()).toEqual({ status: "uncertain" }); expect(mock.put).toHaveBeenCalledTimes(1); });
  it("blocks a stale confirmation before transport", async () => { const id = await review(); mock.revalidate.mockResolvedValue({ status: "blocked", reason: "stale-detail" }); expect(await (await call({ action: "confirm", reviewId: id, confirmed: true })).json()).toEqual({ status: "not-submitted" }); expect(mock.put).not.toHaveBeenCalled(); });
  it("cancel and changed credentials invalidate confirmation", async () => { let id = await review(); expect(await (await call({ action: "cancel", reviewId: id })).json()).toEqual({ status: "not-submitted" }); expect(await (await call({ action: "confirm", reviewId: id, confirmed: true })).json()).toEqual({ status: "not-submitted" }); id = await review(); mock.credentials.mockResolvedValue({ base: "http://localhost:18080", token: "other-token" }); expect(await (await call({ action: "confirm", reviewId: id, confirmed: true })).json()).toEqual({ status: "not-submitted" }); expect(mock.put).not.toHaveBeenCalled(); });
  it("lost response and failed readback remain reserved; later recovery reads without sending again", async () => { const id = await review(); mock.put.mockRejectedValue(Error("lost response")); mock.observe.mockReset().mockResolvedValueOnce(state().before).mockRejectedValueOnce(Error("read unavailable")).mockResolvedValue(state().after); expect(await (await call({ action: "confirm", reviewId: id, confirmed: true })).json()).toEqual({ status: "uncertain" }); expect(await (await call({ action: "recover" })).json()).toEqual({ status: "applied" }); expect(mock.put).toHaveBeenCalledTimes(1); });
});

it("confirmation and recovery tolerate undated clock drift without allowing another PUT", async () => {
  const s = state();
  for (const e of s.review.endpoints) Object.assign(e.attributes, { current_balance_date: "2026-12-02T21:48:48+08:00" });
  s.before.endpoints = structuredClone(s.review.endpoints);
  for (const e of s.before.endpoints) Object.assign(e.attributes, { current_balance_date: "2026-12-02T21:48:49+08:00" });
  for (const e of s.after.endpoints) Object.assign(e.attributes, { current_balance_date: "2026-12-02T21:48:50+08:00" });
  mock.prepare.mockResolvedValue({ status: "review", review: s.review, candidate: s.candidate });
  mock.observe.mockReset().mockResolvedValueOnce(s.before).mockResolvedValue(s.after);
  const id = await review(s);
  expect(await (await call({ action: "confirm", reviewId: id, confirmed: true })).json()).toEqual({ status: "applied" });
  expect(await (await call({ action: "recover" })).json()).toEqual({ status: "applied" });
  expect(mock.put).toHaveBeenCalledTimes(1);
});
it("confirmation still rejects endpoint financial changes before reserving transport", async () => {
  const s = state();
  for (const e of s.review.endpoints) Object.assign(e.attributes, { current_balance_date: "2026-12-02T21:48:48+08:00", current_balance: "100" });
  s.before.endpoints = structuredClone(s.review.endpoints);
  Object.assign(s.before.endpoints[1].attributes, { current_balance_date: "2026-12-02T21:48:49+08:00", current_balance: "101" });
  mock.prepare.mockResolvedValue({ status: "review", review: s.review, candidate: s.candidate });
  mock.observe.mockReset().mockResolvedValue(s.before);
  const id = await review(s);
  expect(await (await call({ action: "confirm", reviewId: id, confirmed: true })).json()).toEqual({ status: "not-submitted" });
  expect(mock.put).not.toHaveBeenCalled();
});

it("undo actions require a separate opt-in even when apply is enabled", async () => {
  vi.stubEnv("LEDGERLY_RECONCILIATION_UNDO_DISPOSABLE", "0");
  expect((await call({ action: "undo-review" })).status).toBe(404);
  expect((await call({ action: "undo-confirm", confirmed: true, reviewId: "fabricated" })).status).toBe(404);
  expect(mock.put).not.toHaveBeenCalled();
  vi.stubEnv("LEDGERLY_RECONCILIATION_UNDO_DISPOSABLE", "1");
  vi.stubEnv("LEDGERLY_RECONCILIATION_APPLY_SHA256", "bad");
  expect((await call({ action: "undo-recover" })).status).toBe(404);
  expect(mock.put).not.toHaveBeenCalled();
});

it("enabled undo still rejects missing record and wrong account; recovery never submits", async () => {
  vi.stubEnv("LEDGERLY_RECONCILIATION_UNDO_DISPOSABLE", "1");
  vi.stubEnv("LEDGERLY_RECONCILIATION_APPLY_SHA256", "b".repeat(64));
  expect((await call({ action: "undo-review", accountId: "23" })).status).toBe(400);
  expect(await (await call({ action: "undo-review" })).json()).toEqual({ status: "uncertain" });
  expect(await (await call({ action: "undo-recover" })).json()).toEqual({ status: "not-submitted" });
  expect(mock.put).not.toHaveBeenCalled();
});
