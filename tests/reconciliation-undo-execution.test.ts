import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fixture from "./fixtures/reconciliation-flag-group.json";
import { mapAccount, mapTransaction } from "../lib/firefly/mappers";
import { planReconciliationFlag } from "../lib/firefly/reconciliation-flag-plan";
import { handleRecordedUndo } from "../lib/firefly/reconciliation-undo-execution";
import { reconciliationUndoDigest } from "../lib/firefly/reconciliation-test-gate";
import type { ExecutionRecord, Candidate } from "../lib/firefly/reconciliation-execution";
const prefix = "Parity M32 abcdef123456 ";
let directory: string;
beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), "ledgerly-undo-")); });
afterEach(async () => { await rm(directory, { recursive: true, force: true }); });
async function state() {
  const detail = structuredClone(fixture);
  detail.attributes.group_title = `${prefix}split`;
  for (const s of detail.attributes.transactions) { s.source_name = `${prefix}source`; s.destination_name = `${prefix}destination`; }
  const range = { start: "2025-06-01", end: "2025-06-30" }, today = "2026-12-02";
  const request = { accountId: "22", range, today, selectedJournalIds: ["11"], statementEndingBalance: "60" };
  const statement = { account: mapAccount({ type: "accounts", id: "22", attributes: { type: "asset", name: `${prefix}destination`, active: true, currency_code: "PHP", currency_decimal_places: 2 } }), range, today, opening: { accountId: "22", day: "2025-05-31", currencyCode: "PHP", amount: "0" }, activity: { complete: true, accountId: "22", range, groups: [mapTransaction({ type: "transactions", ...detail })] } };
  const endpoints = ["21", "22"].map(id => ({ id, attributes: { name: `${prefix}${id === "21" ? "source" : "destination"}`, current_balance: id === "21" ? "-100" : "100", type: "asset", active: true, currency_code: "PHP", currency_id: "42", currency_decimal_places: 2, object_has_currency_setting: true } }));
  const associations = { groupId: "31", goalEvents: { complete: true, ids: [] as string[] }, journalLinks: ["11", "12"].map(journalId => ({ journalId, complete: true, ids: [] })) };
  const dated = endpoints.flatMap(e => ["2025-05-31", range.end].map(date => ({ id: e.id, date, amount: date === range.end ? e.attributes.current_balance : "0", currency: "PHP" })));
  const review = { request, statement, detail, endpoints, associations };
  const candidate = planReconciliationFlag(detail, detail, "11", associations);
  if (candidate.status !== "candidate") throw Error("Invalid fixture");
  const before = { statement, detail, endpoints, associations, dated };
  const record: ExecutionRecord = { review, before, candidate };
  const fresh = structuredClone(before);
  fresh.detail.attributes.transactions[0].reconciled = true;
  fresh.statement.activity.groups[0].splits[0].reconciled = true;
  fresh.detail.attributes.updated_at = "2025-06-16T12:00:00+08:00";
  const binding = `binding-${directory}`, secret = "a".repeat(64);
  const bytes = JSON.stringify({ binding, record });
  const file = join(directory, "flag-31.json"), undoFile = join(directory, "undo-31.json");
  await writeFile(file, bytes);
  const digest = createHash("sha256").update(bytes).digest("hex");
  const scope = { account: "22", group: "31", journal: "11", user: "1", directory, prefix };
  const observe = vi.fn(async () => fresh), send = vi.fn<(candidate: Candidate) => Promise<number>>(async () => 200);
  const ctx = { scope, binding, secret, digest, observe, send };
  return { ctx, file, undoFile, bytes, before, fresh, record, observe, send };
}
type State = Awaited<ReturnType<typeof state>>;
const call = (s: State, action: string, extra: Record<string, unknown> = {}) => handleRecordedUndo({ action, accountId: "22", ...extra }, s.ctx);
async function review(s: State) {
  const r = await call(s, "undo-review");
  if (r.status !== "review") throw Error(`Review blocked: ${r.status}`);
  return r.reviewId;
}
const confirm = (s: State, reviewId: string) => call(s, "undo-confirm", { reviewId, confirmed: true });
function successfulReadback(s: State) { s.observe.mockReset().mockResolvedValueOnce(s.fresh).mockResolvedValueOnce(s.fresh).mockResolvedValue(s.before); }
describe("recorded undo coordinator (no backend)", () => {
  it("requires the separate explicit gate and exact digest", () => {
    expect(reconciliationUndoDigest({})).toBe(null);
    expect(reconciliationUndoDigest({ LEDGERLY_RECONCILIATION_UNDO_DISPOSABLE: "1", LEDGERLY_RECONCILIATION_APPLY_SHA256: "bad" })).toBe(null);
    expect(reconciliationUndoDigest({ LEDGERLY_RECONCILIATION_UNDO_DISPOSABLE: "1", LEDGERLY_RECONCILIATION_APPLY_SHA256: "a".repeat(64) })).toBe("a".repeat(64));
  });
  it("rejects missing, modified, wrong binding and out-of-scope records", async () => {
    const s = await state();
    await writeFile(s.file, s.bytes + " "); expect((await call(s, "undo-review")).status).toBe("uncertain");
    await writeFile(s.file, s.bytes); const binding = s.ctx.binding; s.ctx.binding = "wrong"; expect((await call(s, "undo-review")).status).toBe("uncertain"); s.ctx.binding = binding;
    s.ctx.scope.journal = "12"; expect((await call(s, "undo-review")).status).toBe("uncertain"); s.ctx.scope.journal = "11";
    await rm(s.file); expect((await call(s, "undo-review")).status).toBe("uncertain"); expect(s.send).not.toHaveBeenCalled();
  });
  it("requires explicit confirmation; reserves independently, sends once, preserves original and recovers read-only", async () => {
    const s = await state(), id = await review(s);
    expect(s.send).not.toHaveBeenCalled(); expect((await call(s, "undo-confirm", { reviewId: id, confirmed: false })).status).toBe("not-submitted");
    successfulReadback(s); expect((await confirm(s, id)).status).toBe("undone");
    expect(s.send).toHaveBeenCalledTimes(1);
    expect(s.send.mock.calls[0]).toEqual([ { ...s.record.candidate, body: { ...s.record.candidate.body, transactions: s.record.candidate.body.transactions?.map(row => ({ ...row, reconciled: false })) } } ]);
    expect(await readFile(s.file, "utf8")).toBe(s.bytes);
    expect((await readFile(s.undoFile, "utf8")).includes(s.ctx.secret)).toBe(false);
    expect((await confirm(s, id)).status).toBe("uncertain"); expect((await call(s, "undo-recover")).status).toBe("undone"); expect(s.send).toHaveBeenCalledTimes(1);
  });
  it("cancellation, stale metadata and failed/incomplete reads never send", async () => {
    const s = await state(); let id = await review(s); await call(s, "undo-cancel", { reviewId: id }); expect((await confirm(s, id)).status).toBe("not-submitted");
    id = await review(s); const changed = structuredClone(s.fresh); changed.detail.attributes.updated_at = "2025-06-17T12:00:00+08:00"; s.observe.mockResolvedValue(changed); expect((await confirm(s, id)).status).toBe("not-submitted");
    s.observe.mockRejectedValue(Error("incomplete")); expect((await call(s, "undo-review")).status).toBe("uncertain"); expect(s.send).not.toHaveBeenCalled();
  });
  it("fails closed for sibling, balances, association or incomplete activity drift", async () => {
    const s = await state();
    for (const mutate of [(v: typeof s.fresh) => { v.detail.attributes.transactions[1].reconciled = true; }, (v: typeof s.fresh) => { v.endpoints[0].attributes.current_balance = "-101"; }, (v: typeof s.fresh) => { v.associations.goalEvents.ids = ["2"]; }, (v: typeof s.fresh) => { v.statement.activity.complete = false; }]) {
      s.observe.mockResolvedValue(s.fresh); const id = await review(s); const changed = structuredClone(s.fresh); mutate(changed); s.observe.mockResolvedValue(changed); expect((await confirm(s, id)).status).toBe("not-submitted");
    }
    expect(s.send).not.toHaveBeenCalled();
  });
  it("lost response/readback remains reserved; tampered recovery is blocked", async () => {
    const s = await state(), id = await review(s);
    s.send.mockRejectedValue(Error("lost response")); s.observe.mockReset().mockResolvedValueOnce(s.fresh).mockResolvedValueOnce(s.fresh).mockRejectedValueOnce(Error("lost readback")).mockResolvedValue(s.before);
    expect((await confirm(s, id)).status).toBe("uncertain"); expect((await call(s, "undo-recover")).status).toBe("undone");
    const saved = JSON.parse(await readFile(s.undoFile, "utf8")); saved.plan.candidate.body.group_title = "tampered"; await writeFile(s.undoFile, JSON.stringify(saved));
    expect((await call(s, "undo-recover")).status).toBe("uncertain"); expect((await confirm(s, id)).status).toBe("uncertain"); expect(s.send).toHaveBeenCalledTimes(1);
  });
  it("records a definitive rejection only after unchanged readback; never retries", async () => {
    const s = await state(), id = await review(s);
    s.send.mockResolvedValue(422);
    expect((await confirm(s, id)).status).toBe("rejected-unchanged");
    expect((await call(s, "undo-recover")).status).toBe("uncertain");
    expect((await confirm(s, id)).status).toBe("uncertain");
    expect(s.send).toHaveBeenCalledTimes(1);
  });
  it("a pre-existing independent reservation prevents another submit", async () => {
    const s = await state(), id = await review(s); await writeFile(s.undoFile, "partial"); expect((await confirm(s, id)).status).toBe("uncertain"); expect(s.send).not.toHaveBeenCalled(); expect(await readFile(s.file, "utf8")).toBe(s.bytes);
  });
});
