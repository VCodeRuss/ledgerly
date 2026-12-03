import assert from "node:assert/strict";
import { it } from "vitest";
import fixture from "./fixtures/reconciliation-flag-group.json";
import { createBatchReader } from "../lib/firefly/reconciliation-batch-reader";
import { planExpandedStatement } from "../lib/firefly/reconciliation-expanded-plan";
import { upstreamBase } from "../lib/firefly/config";

const base = upstreamBase(), secret = "a".repeat(64), token = "synthetic-token";
const request = { accountId: "22", range: { start: "2025-06-01", end: "2025-06-30" }, today: "2025-07-01", statementEndingBalance: "85.00", selectedJournalIds: ["11"] };
type Reply = { data: unknown; meta?: unknown };
const page = (data: unknown[], total = data.length): Reply => ({ data, meta: { pagination: { total, count: total, per_page: 50, current_page: 1, total_pages: 1 } } });
function mock(change?: (path: string, value: Reply, count: number) => Reply | Response) {
  const requests: string[] = [], counters = new Map<string, number>();
  const transport: typeof fetch = async (input, options) => {
    const u = new URL(String(input)), path = u.pathname.slice(new URL(base).pathname.replace(/\/$/, "").length + "/api/v1/".length), day = u.searchParams.get("date");
    assert.equal(u.origin, new URL(base).origin); assert.equal(options?.method, "GET"); assert.equal(options.redirect, "manual"); assert.equal(options.cache, "no-store"); assert.equal(new Headers(options.headers).get("authorization"), `Bearer ${token}`);
    requests.push(path + (day ? `:${day}` : ""));
    const count = (counters.get(path) ?? 0) + 1; counters.set(path, count);
    let value: Reply;
    const g = { type: "transactions", ...structuredClone(fixture) };
    if (path === "about") value = { data: { version: "6.7.8" } };
    else if (path === "about/user") value = { data: { id: "1" } };
    else if (path === "user-groups") value = page([{ type: "user_groups", id: "1", attributes: { in_use: true, can_see_members: true, members: [{ you: true, user_id: "1", roles: ["owner"] }] } }]);
    else if (path === "accounts/22/transactions") { assert.equal(u.searchParams.get("type"), "all"); assert.equal(u.searchParams.get("start"), request.range.start); assert.equal(u.searchParams.get("end"), request.range.end); value = page([g], 2); }
    else if (path === "transactions/31") value = { data: g };
    else if (["transaction-journals/11/links", "transaction-journals/12/links", "transactions/31/piggy-bank-events"].includes(path)) value = page([]);
    else if (["accounts/21", "accounts/22"].includes(path)) {
      const account = path.slice(-2), dest = account === "22";
      value = { data: { type: "accounts", id: account, attributes: { name: dest ? "Synthetic destination" : "Synthetic source", type: "asset", active: true, currency_id: "42", currency_code: "PHP", currency_decimal_places: 2, object_has_currency_setting: true, current_balance: day === "2025-05-31" ? dest ? "25.00" : "0.00" : dest ? "125.00" : "-100.00", current_balance_date: `${day ?? "2025-07-01"}T12:00:00+08:00` } } };
    } else throw new Error(`Unexpected path ${path}`);
    const result = change ? change(path, value, count) : value;
    return result instanceof Response ? result : Response.json(result);
  };
  return { reader: createBatchReader({ base, token }, secret, transport), requests };
}
it("reads two complete independent observations and all endpoint dated balances", async () => {
  const { reader, requests } = mock(), { owner, snapshot } = await reader.collect(request);
  assert.match(owner, /^[a-f0-9]{64}$/); assert.equal(snapshot.complete, true); assert.equal(snapshot.opening.amount, "25.00"); assert.equal(snapshot.closing.amount, "125.00");
  assert.equal(planExpandedStatement(snapshot, snapshot, request).status, "candidate");
  for (const path of ["accounts/21:2025-05-31", "accounts/21:2025-06-30", "accounts/22:2025-05-31", "accounts/22:2025-06-30", "transactions/31", "transaction-journals/11/links", "transaction-journals/12/links", "transactions/31/piggy-bank-events", "user-groups"]) assert.equal(requests.filter(r => r === path).length, 2);
  assert.equal(JSON.stringify(snapshot).includes(token), false);
  assert.deepEqual(await reader.read(owner, request), snapshot);
});
it("rejects an unrelated owner digest", async () => { await assert.rejects(mock().reader.read("0".repeat(64), request)); });
it("rejects an untrusted upstream or invalid key", () => { assert.throws(() => createBatchReader({ base: "https://example.invalid", token }, secret)); assert.throws(() => createBatchReader({ base, token }, "bad")); });
it("rejects a changed authenticated identity", async () => { await assert.rejects(mock((path, v, n) => path === "about/user" && n === 2 ? { data: { id: "2" } } : v).reader.collect(request)); });
it("rejects an unsupported version", async () => { await assert.rejects(mock((path, v) => path === "about" ? { data: { version: "6.8.0" } } : v).reader.collect(request)); });
it("rejects unavailable administration or membership", async () => { await assert.rejects(mock((path, v) => path === "user-groups" ? page([{ type: "user_groups", id: "1", attributes: { in_use: false, can_see_members: false, members: [] } }]) : v).reader.collect(request)); });
it("rejects incomplete pagination", async () => { await assert.rejects(mock((path, v) => path === "accounts/22/transactions" ? { ...v, meta: { pagination: { total: 3, count: 2, per_page: 50, current_page: 1, total_pages: 1 } } } : v).reader.collect(request)); });
it("rejects raw list and detail disagreement", async () => { await assert.rejects(mock((path, v) => path === "transactions/31" ? { data: { type: "transactions", ...fixture, attributes: { ...fixture.attributes, group_title: "Changed" } } } : v).reader.collect(request)); });
it("rejects association presence or failed association reads", async () => { await assert.rejects(mock((path, v) => path === "transaction-journals/11/links" ? page([{ id: "99" }]) : v).reader.collect(request)); await assert.rejects(mock((path, v) => path === "transactions/31/piggy-bank-events" ? new Response(null, { status: 503 }) : v).reader.collect(request)); });
it("rejects a peer dated balance that drifts between complete reads", async () => { await assert.rejects(mock((path, v, n) => { if (path === "accounts/21" && n === 6) { const a = v.data as { attributes: Record<string, unknown> }; a.attributes.current_balance = "-99.00"; } return v; }).reader.collect(request)); });
it("rejects missing or mismatched dates and redirects", async () => { await assert.rejects(mock((path, v, n) => { if (path === "accounts/21" && n === 2) { const a = v.data as { attributes: Record<string, unknown> }; a.attributes.current_balance_date = "2025-05-30T00:00:00Z"; } return v; }).reader.collect(request)); await assert.rejects(mock((path, v) => path === "about" ? new Response(null, { status: 302, headers: { location: "https://example.invalid" } }) : v).reader.collect(request)); });
it("rejects same-day and future requests before any network read", async () => { const m = mock(); await assert.rejects(m.reader.collect({ ...request, range: { start: "2025-06-01", end: "2025-06-01" } })); await assert.rejects(m.reader.collect({ ...request, today: "2030-01-01" })); assert.equal(m.requests.length, 0); });
it("rejects a role change or malformed undated balance timestamp", async () => {
  await assert.rejects(mock((path, v, n) => path === "user-groups" && n === 2 ? page([{ type: "user_groups", id: "1", attributes: { in_use: true, can_see_members: true, members: [{ you: true, user_id: "1", roles: ["full"] }] } }]) : v).reader.collect(request));
  await assert.rejects(mock((path, v, n) => { if (path === "accounts/21" && n === 1) (v.data as { attributes: Record<string, unknown> }).attributes.current_balance_date = "2025-07-01invalid"; return v; }).reader.collect(request));
});
it("rejects an oversized body before parsing", async () => { await assert.rejects(mock((path, v) => path === "about" ? new Response("x".repeat(2 * 1024 * 1024 + 1), { headers: { "content-type": "application/json" } }) : v).reader.collect(request)); });

it("rejects hidden membership, read-only roles and wrong administration even with HTTP 200", async () => {
  for (const attributes of [
    { in_use: true, can_see_members: false, members: [{ you: true, user_id: "1", roles: ["owner"] }] },
    { in_use: true, can_see_members: true, members: [{ you: true, user_id: "1", roles: ["ro"] }] },
    { in_use: true, can_see_members: true, members: [{ you: true, user_id: "2", roles: ["owner"] }] },
    { in_use: true, can_see_members: true, members: [{ you: true, user_id: "1", roles: ["owner"] }, { you: false, user_id: "1", roles: ["ro"] }] },
  ]) await assert.rejects(mock((path, v) => path === "user-groups" ? page([{ type: "user_groups", id: "1", attributes }]) : v).reader.collect(request));
  await assert.rejects(mock((path, v) => path === "user-groups" ? page([{ type: "user_groups", id: "2", attributes: { in_use: true, can_see_members: true, members: [{ you: true, user_id: "1", roles: ["owner"] }] } }]) : v).reader.collect(request));
});
it("rejects incomplete or ambiguous administration inventory", async () => {
  const row = { type: "user_groups", id: "1", attributes: { in_use: true, can_see_members: true, members: [{ you: true, user_id: "1", roles: ["mng_trx"] }] } };
  for (const reply of [page([row], 2), page([row, row]), page([row, { ...row, id: "2" }]), page([])]) await assert.rejects(mock((path, v) => path === "user-groups" ? reply : v).reader.collect(request));
});

it("accepts only undated timestamp volatility while retaining exact raw dated evidence", async () => {
  const { reader } = mock((path, v, n) => {
    if (path === "accounts/22" && n === 4) (v.data as { attributes: Record<string, unknown> }).attributes.current_balance_date = "2025-07-01T12:00:01+08:00";
    return v;
  });
  const { snapshot } = await reader.collect(request);
  assert.equal(snapshot.endpoints.find(e => e.id === "22")?.attributes.current_balance_date, "2025-07-01T12:00:01+08:00");
  assert.equal(planExpandedStatement(snapshot, snapshot, request).status, "candidate");
});
it("rejects a changed undated balance, malformed drift, or any dated timestamp drift", async () => {
  for (const [n, fields] of [
    [4, { current_balance: "126.00", current_balance_date: "2025-07-01T12:00:01+08:00" }],
    [4, { current_balance_date: "2025-07-01T25:00:00+08:00" }],
    [5, { current_balance_date: "2025-05-31T12:00:01+08:00" }],
    [4, { updated_at: "2025-07-01T12:00:01+08:00", current_balance_date: "2025-07-01T12:00:01+08:00" }],
  ] as const) await assert.rejects(mock((path, v, count) => {
    if (path === "accounts/22" && count === n) Object.assign((v.data as { attributes: Record<string, unknown> }).attributes, fields);
    return v;
  }).reader.collect(request));
});
