import { createFireflyClient } from "./client";
import { mapPage, mapSingle, mapTransaction, type Transaction } from "./mappers";
import { record } from "./mappers/read";
import { loadReconciliationStatement, type StatementData } from "./reconciliation-api";
import { reconciliationStatement } from "./reconciliation-model";
import { planReconciliationFlag, type FlagAssociationEvidence, type FlagPlan } from "./reconciliation-flag-plan";
import { requireCompletePages } from "./pagination";
import { blockedPreflight, samePreflightData, sameUndatedEndpoints, sameStatementPreview, statementEligibility, validFlagRequest, type BlockedPreflight, type FlagRequest } from "./reconciliation-preflight";

type RawDetail = { id: string; attributes: Record<string, unknown> };
type Candidate = Extract<FlagPlan, { status: "candidate" }>;
type Endpoint = { id: string; attributes: Record<string, unknown> };
// In-memory review data only; never accept this object from a client as server
// write authorization. A future executor must own the snapshot/confirmation.
export type FlagReview = Readonly<{ request: FlagRequest; statement: StatementData; detail: RawDetail; endpoints: readonly Endpoint[]; associations: FlagAssociationEvidence }>;
export type FlagReviewResult = BlockedPreflight | { status: "review"; review: FlagReview; candidate: Candidate };
function checked(data: unknown, response: Response): unknown {
  if (!response.ok || data === undefined) throw new Error("Read incomplete");
  return data;
}
function rawDetail(raw: unknown, type: string, id: string): RawDetail {
  const value = record(raw);
  if (value.type !== type || value.id !== id) throw new Error("Read identity mismatch");
  return { id, attributes: record(value.attributes) };
}
async function readGroup(id: string, signal?: AbortSignal, client = createFireflyClient()) {
  const r = await client.GET("/v1/transactions/{id}", { params: { path: { id } }, signal });
  return mapSingle(checked(r.data, r.response), raw => ({ detail: rawDetail(raw, "transactions", id), mapped: mapTransaction(raw) }));
}
async function readEndpoint(id: string, signal?: AbortSignal, client = createFireflyClient()) {
  const r = await client.GET("/v1/accounts/{id}", { params: { path: { id } }, signal });
  return mapSingle(checked(r.data, r.response), raw => rawDetail(raw, "accounts", id));
}
function endpointMatches(endpoint: Endpoint, expectedId: string, name: string | null, currencyId: string | null | undefined) {
  const a = endpoint.attributes;
  return endpoint.id === expectedId && typeof currencyId === "string" && a.name === name && a.type === "asset" && a.active === true && a.object_has_currency_setting === true && a.currency_id === currencyId && a.currency_code === "PHP" && a.currency_decimal_places === 2;
}
async function readAssociations(group: Transaction, signal?: AbortSignal, client = createFireflyClient()): Promise<FlagAssociationEvidence> {
  // Any association is ineligible. Only identity and completeness are needed;
  // malformed rows also fail closed. No mutation-capable helper is called.
  const identity = (raw: unknown) => {
    const value = record(raw);
    if (typeof value.id !== "string" || !/^[1-9]\d*$/.test(value.id)) throw new Error("Invalid association identity");
    return { id: value.id };
  };
  const events = await requireCompletePages(async (page, signal) => {
    const r = await client.GET("/v1/transactions/{id}/piggy-bank-events", { params: { path: { id: group.id }, query: { page, limit: 50 } }, signal });
    return mapPage(checked(r.data, r.response), identity);
  }, { signal });
  const links: FlagAssociationEvidence["journalLinks"][number][] = [];
  for (const split of group.splits) {
    if (!split.journalId) throw new Error("Missing journal identity");
    const id = split.journalId;
    const rows = await requireCompletePages(async (page, signal) => {
      const r = await client.GET("/v1/transaction-journals/{id}/links", { params: { path: { id }, query: { page, limit: 50 } }, signal });
      return mapPage(checked(r.data, r.response), identity);
    }, { signal });
    links.push({ journalId: id, complete: true, ids: rows.map(row => row.id) });
  }
  return { groupId: group.id, goalEvents: { complete: true, ids: events.map(event => event.id) }, journalLinks: links };
}

/** Read-only preparation. Recompute the decimal model, compare the current
 * statement to the user's preview and cross-check the complete raw group. No
 * mutation requests, permission changes, durable state or correction creation. */
export async function prepareFlagReview(preview: StatementData, input: FlagRequest, signal?: AbortSignal, client = createFireflyClient()): Promise<FlagReviewResult> {
  try {
    signal?.throwIfAborted();
    const request = structuredClone(input), prior = structuredClone(preview);
    if (!validFlagRequest(request)) return blockedPreflight("invalid-request");
    const calculate = (data: StatementData) => reconciliationStatement({ ...data, selectedJournalIds: request.selectedJournalIds, statementEndingBalance: request.statementEndingBalance });
    const eligibility = statementEligibility(prior, request, calculate(prior));
    if (eligibility.status === "blocked") return eligibility;
    const statement = await loadReconciliationStatement(request.accountId, request.range, request.today, signal, client);
    const fresh = statementEligibility(statement, request, calculate(statement));
    if (fresh.status === "blocked") return fresh;
    if (!sameStatementPreview(prior, statement)) return blockedPreflight("stale-statement");
    const { detail, mapped } = await readGroup(fresh.group.id, signal, client);
    if (!samePreflightData(fresh.group, mapped)) return blockedPreflight("stale-detail");
    const associations = await readAssociations(mapped, signal, client);
    const candidate = planReconciliationFlag(detail, detail, fresh.journalId, associations);
    if (candidate.status === "blocked") return blockedPreflight(candidate.reason === "unverified-associations" ? candidate.reason : "unsupported-group");
    const split = candidate.body.transactions?.[0];
    const sourceId = split?.source_id, destinationId = split?.destination_id;
    if (!split || !sourceId || !destinationId) return blockedPreflight("unsupported-endpoint");
    const source = await readEndpoint(sourceId, signal, client), destination = await readEndpoint(destinationId, signal, client);
    if (!endpointMatches(source, sourceId, mapped.splits[0].source.name, split.currency_id) || !endpointMatches(destination, destinationId, mapped.splits[0].destination.name, split.currency_id)) return blockedPreflight("unsupported-endpoint");
    // Bracket the detailed reads with another complete statement read. This is
    // a consistency check, not an atomic snapshot or an external write lock.
    const final = await loadReconciliationStatement(request.accountId, request.range, request.today, signal, client);
    const finalEligibility = statementEligibility(final, request, calculate(final));
    if (finalEligibility.status === "blocked") return finalEligibility;
    if (!sameStatementPreview(statement, final)) return blockedPreflight("stale-statement");
    const last = await readGroup(fresh.group.id, signal, client);
    if (!samePreflightData(detail, last.detail) || !samePreflightData(finalEligibility.group, last.mapped)) return blockedPreflight("stale-detail");
    signal?.throwIfAborted();
    return { status: "review", review: { request, statement: final, detail: last.detail, endpoints: [source, destination], associations }, candidate };
  } catch {
    signal?.throwIfAborted();
    return blockedPreflight("read-incomplete");
  }
}

/** Fresh independent review at the later explicit confirmation boundary.
 * Return only a candidate; the actual executor/recovery gate is M3.2c. */
export async function revalidateFlagReview(review: FlagReview, signal?: AbortSignal, client = createFireflyClient()): Promise<BlockedPreflight | Candidate> {
  const original = structuredClone(review);
  const fresh = await prepareFlagReview(original.statement, original.request, signal, client);
  if (fresh.status === "blocked") return fresh;
  if (!samePreflightData(original.detail, fresh.review.detail) || !sameUndatedEndpoints(original.endpoints, fresh.review.endpoints) || !samePreflightData(original.associations, fresh.review.associations)) return blockedPreflight("stale-detail");
  const candidate = planReconciliationFlag(original.detail, fresh.review.detail, original.request.selectedJournalIds[0], fresh.review.associations);
  return candidate.status === "candidate" ? candidate : blockedPreflight("stale-detail");
}

/** Independent scoped readback. No use of the mutation response as evidence. */
export async function observeFlagReview(review: FlagReview, client: ReturnType<typeof createFireflyClient>) {
  const { request } = review;
  const statement = await loadReconciliationStatement(request.accountId, request.range, request.today, undefined, client);
  const { detail, mapped } = await readGroup(review.detail.id, undefined, client);
  const endpoints = [];
  const dated = [];
  for (const endpoint of review.endpoints) {
    endpoints.push(await readEndpoint(endpoint.id, undefined, client));
    for (const date of [review.statement.opening!.day, request.range.end]) {
      const r = await client.GET("/v1/accounts/{id}", { params: { path: { id: endpoint.id }, query: { date } } });
      const raw = mapSingle(checked(r.data, r.response), value => rawDetail(value, "accounts", endpoint.id));
      const a = raw.attributes;
      if (typeof a.current_balance !== "string" || !/^-?\d+(?:\.\d+)?$/.test(a.current_balance) || typeof a.current_balance_date !== "string" || a.current_balance_date.slice(0, 10) !== date) throw new Error("Incomplete dated read");
      dated.push({ id: endpoint.id, date, amount: a.current_balance, currency: a.currency_code });
    }
  }
  const associations = await readAssociations(mapped, undefined, client);
  return { detail, statement, endpoints, dated, associations };
}
