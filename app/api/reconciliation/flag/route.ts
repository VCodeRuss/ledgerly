import { createHmac, randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import createClient from "openapi-fetch";
import type { paths } from "@/lib/firefly/generated/schema";
import { allowedHost, sameOrigin, upstreamBase, TESTED_VERSION } from "@/lib/firefly/config";
import { credentials } from "@/lib/firefly/session";
import { validateConnection } from "@/lib/firefly/connection";
import { apiError } from "@/lib/firefly/proxy";
import { shiftDay } from "@/lib/firefly/calendar-date";
import { loadReconciliationStatement, type StatementData } from "@/lib/firefly/reconciliation-api";
import { prepareFlagReview, revalidateFlagReview, observeFlagReview, type FlagReview } from "@/lib/firefly/reconciliation-preflight-api";
import { samePreflightData, sameUndatedEndpoints, sameStatementPreview, validFlagRequest, type FlagRequest } from "@/lib/firefly/reconciliation-preflight";
import { executeFlagOnce, observedOutcome } from "@/lib/firefly/reconciliation-execution";
import { reserveFlagOperation, readFlagOperation } from "@/lib/firefly/reconciliation-journal";
import { handleRecordedUndo } from "@/lib/firefly/reconciliation-undo-execution";
import { reconciliationUndoDigest, reconciliationTestScope } from "@/lib/firefly/reconciliation-test-gate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// This route remains disposable-only. The subsequent live harness must verify
// Docker context, pinned image, synthetic identity and original fixture before
// supplying the opt-in environment. No general-purpose flag PUT proxy.
const reviews = new Map<string, { binding: string; expires: number; review: FlagReview }>();
const busy = new Set<string>();
const reply = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "no-store, private", "X-Content-Type-Options": "nosniff" } });
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const limit = 128 * 1024;
async function body(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" || !request.body) throw new Error("invalid body");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) { const next = await reader.read(); if (next.done) break; size += next.value.length; if (size > limit) { await reader.cancel(); throw new Error("oversized body"); } chunks.push(next.value); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
function scoped(review: FlagReview, scope: NonNullable<ReturnType<typeof reconciliationTestScope>>) {
  return review.request.accountId === scope.account && review.detail.id === scope.group && review.request.selectedJournalIds[0] === scope.journal && review.detail.attributes.user === scope.user && typeof review.detail.attributes.group_title === "string" && review.detail.attributes.group_title.startsWith(scope.prefix) && review.endpoints.every(e => typeof e.attributes.name === "string" && e.attributes.name.startsWith(scope.prefix));
}
export async function POST(request: Request) {
  if (!allowedHost(request) || !sameOrigin(request)) return apiError("Cross-origin request rejected.", 403);
  try {
    if (process.env.LEDGERLY_BATCH_PRODUCTION === "1") return apiError("Reconciliation writes are not enabled.",404);
    const scope = reconciliationTestScope(process.env, upstreamBase());
    const secret = process.env.LEDGERLY_SESSION_SECRET;
    if (!scope || !isAbsolute(scope.directory) || !secret || !/^[a-f0-9]{64}$/i.test(secret)) return apiError("Reconciliation writes are not enabled.", 404);
    const session = await credentials();
    if (!session || session.base !== "http://localhost:18080") return apiError("Reconciliation writes are not enabled.", 404);
    const identity = await validateConnection(session);
    if (identity.version.replace(/^v/, "") !== TESTED_VERSION || identity.userId !== scope.user) return apiError("Disposable identity mismatch.", 403);
    if (!(await stat(scope.directory)).isDirectory()) return apiError("Recovery storage unavailable.", 503);
    const file = join(scope.directory, `flag-${scope.group}.json`);
    const binding = createHmac("sha256", Buffer.from(secret, "hex")).update(JSON.stringify([session.base, session.token, scope.account, scope.group, scope.journal, scope.prefix, scope.directory])).digest("hex");
    const client = createClient<paths>({ baseUrl: `${session.base}/api`, headers: { Authorization: `Bearer ${session.token}`, Accept: "application/json" }, fetch: req => fetch(req, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(15000) }) });
    const input = await body(request);
    if (!object(input) || input.accountId !== scope.account) return apiError("Invalid reconciliation request.", 400);
    // Serialize requests for the same operation in this process; exclusive file
    // creation is the cross-process submission guard. No automatic cleanup.
    if (busy.has(file)) return reply({ status: "uncertain" });
    busy.add(file);
    try {
      if (typeof input.action === "string" && input.action.startsWith("undo-")) {
        const digest = reconciliationUndoDigest(process.env);
        if (!digest) return apiError("Reconciliation undo is not enabled.", 404);
        return reply(await handleRecordedUndo(input, { scope, binding, secret, digest, observe: review => observeFlagReview(review, client), send: async proposed => (await client.PUT("/v1/transactions/{id}", { params: { path: { id: proposed.groupId } }, body: proposed.body })).response.status }));
      }
      const existing = await stat(file).then(() => true, (e: NodeJS.ErrnoException) => { if (e.code === "ENOENT") return false; throw e; });
      if (input.action === "recover") {
        if (!existing) return reply({ status: "not-submitted" });
        try {
          const saved = await readFlagOperation(file);
          if (saved.binding !== binding || !scoped(saved.record.review, scope)) return reply({ status: "uncertain" });
          const outcome = observedOutcome(saved.record, await observeFlagReview(saved.record.review, client));
          return reply({ status: outcome === "applied" ? "applied" : "uncertain" });
        } catch { return reply({ status: "uncertain" }); }
      }
      if (existing) return reply({ status: "uncertain" });
      if (input.action === "review") {
        const proposed = input.request;
        if (!object(proposed) || !object(proposed.range) || !object(input.preview)) return apiError("Invalid reconciliation request.", 400);
        // Conservative server date: never authorize a statement ending on a
        // possibly still-current calendar day in any relevant timezone.
        const today = shiftDay(new Date().toISOString().slice(0, 10), -1);
        const intent = { ...proposed, today } as FlagRequest;
        if (intent.accountId !== scope.account || !validFlagRequest(intent) || intent.selectedJournalIds[0] !== scope.journal) return reply({ status: "not-submitted" });
        const fresh = await loadReconciliationStatement(intent.accountId, intent.range, intent.today, undefined, client);
        const prior = { ...input.preview, today } as StatementData;
        if (!sameStatementPreview(prior, fresh)) return reply({ status: "not-submitted" });
        const prepared = await prepareFlagReview(fresh, intent, undefined, client);
        if (prepared.status !== "review" || !scoped(prepared.review, scope)) return reply({ status: "not-submitted" });
        for (const [key, value] of reviews) if (value.expires < Date.now() || value.binding === binding) reviews.delete(key);
        if (reviews.size >= 16) return apiError("Too many pending reviews.", 503);
        const reviewId = randomUUID();
        reviews.set(reviewId, { binding, expires: Date.now() + 5 * 60_000, review: prepared.review });
        return reply({ status: "review", reviewId, groupId: scope.group, title: prepared.candidate.body.group_title, range: intent.range, ending: intent.statementEndingBalance, rows: prepared.candidate.body.transactions?.map(s => ({ journalId: s.transaction_journal_id, description: s.description, amount: s.amount, date: s.date, source: prepared.review.endpoints[0].attributes.name, destination: prepared.review.endpoints[1].attributes.name, selected: s.reconciled })) });
      }
      if (input.action === "cancel" && typeof input.reviewId === "string") {
        const pending = reviews.get(input.reviewId);
        if (pending?.binding === binding) reviews.delete(input.reviewId);
        return reply({ status: "not-submitted" });
      }
      if (input.action !== "confirm" || typeof input.reviewId !== "string" || input.confirmed !== true) return apiError("Explicit confirmation required.", 400);
      const pending = reviews.get(input.reviewId);
      if (!pending || pending.binding !== binding || pending.expires < Date.now()) return reply({ status: "not-submitted" });
      reviews.delete(input.reviewId); // single use, even if preflight fails
      const review = pending.review;
      if (!scoped(review, scope)) return reply({ status: "not-submitted" });
      const before = await observeFlagReview(review, client);
      if (!sameStatementPreview(review.statement, before.statement) || !samePreflightData(review.detail, before.detail) || !sameUndatedEndpoints(review.endpoints, before.endpoints) || !samePreflightData(review.associations, before.associations)) return reply({ status: "not-submitted" });
      const candidate = await revalidateFlagReview(review, undefined, client);
      if (candidate.status !== "candidate" || candidate.groupId !== scope.group || candidate.journalId !== scope.journal) return reply({ status: "not-submitted" });
      const record = { review, before, candidate };
      const status = await executeFlagOnce(record, {
        claim: saved => reserveFlagOperation(file, { binding, record: saved }),
        send: async proposed => (await client.PUT("/v1/transactions/{id}", { params: { path: { id: proposed.groupId } }, body: proposed.body })).response.status,
        observe: () => observeFlagReview(review, client),
      });
      // A claim error may indicate an existing/partial reservation: never imply
      // it is safe to submit again. Read-only recovery is the sole continuation.
      return reply({ status: status === "not-submitted" ? "uncertain" : status });
    } finally { busy.delete(file); }
  } catch { return reply({ status: "uncertain" }); }
}
