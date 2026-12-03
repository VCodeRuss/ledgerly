import { createHmac } from "node:crypto";
import { upstreamBase, validToken } from "./config";
import { exactReportRange, shiftDay, validDay } from "./calendar-date";
import { mapPage, mapSingle, record, array } from "./mappers/read";
import { requireCompletePages, requireCompleteTransactionPages } from "./pagination";
import { MAX_RECONCILIATION_GROUPS } from "./reconciliation-batch-progress";
import { MAX_RECONCILIATION_JOURNALS, type ExpandedRequest, type ExpandedSnapshot } from "./reconciliation-expanded-plan";
import type { FlagAssociationEvidence } from "./reconciliation-flag-plan";
import { sameBatchSnapshot } from "./reconciliation-batch-snapshot";
import { TESTED_VERSION } from "./version";

// Server-only candidate reader. No write method, route, provisioning or UI.
// Credentials must come from the authenticated server session, not request JSON.
type Credentials = { base: string; token: string };
type Raw = { id: string; attributes: Record<string, unknown> };
type Listed = { id: string; title: string | null; splits: { journalId: string }[]; raw: Raw };
type Endpoint = Raw & { dated: Raw[] };
const fail = (): never => { throw new Error("Reconciliation evidence unavailable"); };
const id = (v: unknown): string => typeof v === "string" && /^[1-9]\d{0,15}$/.test(v) ? v : fail();
const maxBody = 2 * 1024 * 1024;
const maxTotal = 32 * 1024 * 1024;
const maxSnapshot = 4 * 1024 * 1024;
function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v !== null && typeof v === "object") return Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, x]) => [k, canonical(x)]));
  return v;
}
const equal = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
function raw(value: unknown, type: string, expected?: string): Raw {
  const r = record(value), actual = id(r.id);
  if (r.type !== type || (expected !== undefined && actual !== expected)) return fail();
  return { id: actual, attributes: record(r.attributes) };
}
function listed(value: unknown): Listed {
  const g = raw(value, "transactions"), title = g.attributes.group_title;
  if (title !== null && typeof title !== "string") return fail();
  const splits = array(g.attributes.transactions).map(v => ({ journalId: id(record(v).transaction_journal_id) }));
  if (!splits.length || splits.length > 10) return fail();
  return { id: g.id, title, splits, raw: g };
}
function dateBalance(a: Raw, day?: string) {
  const { current_balance: amount, current_balance_date: date, currency_code: currencyCode } = a.attributes;
  if (typeof amount !== "string" || !/^-?\d+(?:\.\d+)?$/.test(amount) || typeof date !== "string" || !validDay(date.slice(0, 10)) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(date) || !Number.isFinite(Date.parse(date)) || (day !== undefined && date.slice(0, 10) !== day) || typeof currencyCode !== "string" || !/^[A-Z]{3}$/.test(currencyCode)) return fail();
  return { accountId: a.id, day: date.slice(0, 10), currencyCode, amount };
}
function compareAccountIdentity(a: Raw, b: Raw) {
  return a.id === b.id && ["name", "type", "active", "currency_id", "currency_code", "currency_decimal_places", "object_has_currency_setting"].every(key => equal(a.attributes[key], b.attributes[key]));
}
function checkListDetail(parts: Raw[], detail: Raw) {
  const { transactions, ...meta } = detail.attributes;
  const rows = array(transactions).map(recordRow => record(recordRow));
  const seen = new Set<string>();
  for (const part of parts) {
    const { transactions: fragment, ...attributes } = part.attributes;
    if (part.id !== detail.id || !equal(attributes, meta)) return fail();
    for (const value of array(fragment)) {
      const s = record(value), journal = id(s.transaction_journal_id);
      if (seen.has(journal) || rows.filter(r => r.transaction_journal_id === journal && equal(r, s)).length !== 1) return fail();
      seen.add(journal);
    }
  }
  if (seen.size !== rows.length) return fail();
}
// Fixed base, fixed GET-only paths, no redirects or pagination URLs supplied by
// upstream. Session token is only used in headers and opaque owner derivation.
export function createBatchReader(credentials: Credentials, secret: string, transport: typeof fetch = fetch, binding: "token" | "identity" = "token") {
  const { base, token } = credentials;
  if (base !== upstreamBase() || !validToken(token) || !/^[a-f0-9]{64}$/i.test(secret) || (binding !== "token" && binding !== "identity")) return fail();
  function readContext(externalSignal?: AbortSignal) {
    const deadline = AbortSignal.timeout(90_000);
    const signal = externalSignal ? AbortSignal.any([externalSignal, deadline]) : deadline;
    let calls = 0, totalBytes = 0;
    async function get(path: string, params: Record<string, string> = {}) {
      signal.throwIfAborted();
      if (++calls > 1800) return fail();
      const url = `${base}/api/v1/${path}${Object.keys(params).length ? `?${new URLSearchParams(params)}` : ""}`;
      const response = await transport(url, { method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store", redirect: "manual", signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) });
      if (!response.ok || !response.headers.get("content-type")?.includes("json") || !response.body) return fail();
      const reader = response.body.getReader(), chunks: Uint8Array[] = [];
      let size = 0;
      while (true) { const part = await reader.read(); if (part.done) break; size += part.value.length; totalBytes += part.value.length; if (size > maxBody || totalBytes > maxTotal) { await reader.cancel(); return fail(); } chunks.push(part.value); }
      signal.throwIfAborted();
      return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
    }
    async function identity() {
      const about = record(record(await get("about")).data), user = record(record(await get("about/user")).data);
      if (typeof about.version !== "string" || about.version.replace(/^v/, "") !== TESTED_VERSION) return fail();
      return id(typeof user.id === "number" && Number.isSafeInteger(user.id) ? String(user.id) : user.id);
    }
    async function administration(groupId: string | undefined, userId: string) {
      // Firefly 6.7.8 ShowController omits collectMetaData; IndexController
      // explicitly populates membership and active-administration evidence.
      const available = await requireCompletePages(async page => mapPage(await get("user-groups", { page: String(page), limit: "50" }), v => raw(v, "user_groups")), { signal, maxPages: 4, maxItems: 200 });
      const active = available.filter(g => g.attributes.in_use === true);
      if (active.length !== 1 || (groupId !== undefined && active[0].id !== groupId)) return fail();
      const a = active[0].attributes;
      if (a.can_see_members !== true) return fail();
      const members = array(a.members).map(v => record(v));
      const own = members.filter(m => m.you === true);
      if (own.length !== 1 || own[0].user_id !== userId || members.filter(m => m.user_id === userId).length !== 1) return fail();
      const roles = array(own[0].roles);
      if (!roles.every(r => typeof r === "string") || !roles.some(r => r === "owner" || r === "full" || r === "mng_trx")) return fail();
      return { groupId: active[0].id, roles: [...roles].sort() };
    }
    return { signal, get, identity, administration };
  }
  const ownerFor = (userId: string, groupId: string) => createHmac("sha256", Buffer.from(secret, "hex")).update(JSON.stringify(binding === "identity"
    ? ["ledgerly-batch-owner-v2", base, userId, groupId]
    : ["ledgerly-batch-owner-v1", base, token, userId, groupId])).digest("hex");
  async function authenticate() {
    const { identity, administration } = readContext();
    const userId = await identity(), admin = await administration(undefined, userId);
    if (await identity() !== userId) return fail();
    return ownerFor(userId, admin.groupId);
  }
  async function collect(input: ExpandedRequest, externalSignal?: AbortSignal) {
    const request = structuredClone(input), accountId = id(request.accountId);
    const { range, today } = request;
    exactReportRange(range, today);
    const safeToday = shiftDay(new Date().toISOString().slice(0, 10), -1);
    if (range.start >= range.end || range.end >= today || today > safeToday) return fail();
    const openingDay = shiftDay(range.start, -1);
    const { signal, get, identity, administration } = readContext(externalSignal);
    const userId = await identity();
    async function scan() {
      const fragments = new Map<string, Raw[]>();
      const readGroup = async (groupId: string) => mapSingle(await get(`transactions/${id(groupId)}`), v => { const g = listed(v); return g.id === groupId ? g : fail(); });
      const list = await requireCompleteTransactionPages(async page => {
        const p = mapPage(await get(`accounts/${accountId}/transactions`, { page: String(page), limit: "50", start: range.start, end: range.end, type: "all" }), listed);
        for (const g of p.items) { const parts = fragments.get(g.id) ?? []; parts.push(g.raw); fragments.set(g.id, parts); }
        return p;
      }, { signal, maxPages: 100, maxItems: MAX_RECONCILIATION_JOURNALS, fetchGroup: readGroup });
      if (!list.length || list.length > MAX_RECONCILIATION_GROUPS) return fail();
      const groups: Raw[] = [], endpointIds = new Set<string>(), associations: FlagAssociationEvidence[] = [];
      let userGroupId: string | undefined;
      const associationIds = async (path: string) => (await requireCompletePages(async page => mapPage(await get(path, { page: String(page), limit: "50" }), value => ({ id: id(record(value).id) })), { signal, maxPages: 2, maxItems: 100 })).map(x => x.id);
      for (const entry of list.sort((a, b) => a.id.localeCompare(b.id))) {
        const g = (await readGroup(entry.id)).raw;
        checkListDetail(fragments.get(g.id) ?? [], g);
        if (g.attributes.user !== userId) return fail();
        const admin = id(g.attributes.user_group);
        if (userGroupId !== undefined && userGroupId !== admin) return fail();
        userGroupId = admin;
        const journalLinks: FlagAssociationEvidence["journalLinks"][number][] = [];
        for (const value of array(g.attributes.transactions)) {
          const s = record(value), journalId = id(s.transaction_journal_id), source = id(s.source_id), destination = id(s.destination_id);
          const day = typeof s.date === "string" ? s.date.slice(0, 10) : "";
          if (s.user !== userId || !validDay(day) || day < range.start || day > range.end || (source === accountId) === (destination === accountId)) return fail();
          endpointIds.add(source); endpointIds.add(destination);
          const ids = await associationIds(`transaction-journals/${journalId}/links`);
          if (ids.length) return fail();
          journalLinks.push({ journalId, complete: true, ids });
        }
        const ids = await associationIds(`transactions/${g.id}/piggy-bank-events`);
        if (ids.length) return fail();
        groups.push(g); associations.push({ groupId: g.id, goalEvents: { complete: true, ids }, journalLinks });
      }
      if (!userGroupId || !endpointIds.has(accountId) || endpointIds.size > 200) return fail();
      const admin = await administration(userGroupId, userId);
      const endpoints: Endpoint[] = [];
      for (const endpointId of [...endpointIds].sort()) {
        const accountAt = async (date?: string) => mapSingle(await get(`accounts/${endpointId}`, date ? { date } : {}), v => raw(v, "accounts", endpointId));
        const a = await accountAt(), opening = await accountAt(openingDay), closing = await accountAt(range.end);
        if (!compareAccountIdentity(a, opening) || !compareAccountIdentity(a, closing)) return fail();
        dateBalance(a); dateBalance(opening, openingDay); dateBalance(closing, range.end);
        endpoints.push({ ...a, dated: [opening, closing] });
      }
      const statement = endpoints.find(e => e.id === accountId);
      if (!statement || statement.attributes.type !== "asset" || statement.attributes.active !== true) return fail();
      const snapshot: ExpandedSnapshot & { administration: typeof admin } = { complete: true, accountId, userId, userGroupId, range, today, opening: dateBalance(statement.dated[0], openingDay), closing: dateBalance(statement.dated[1], range.end), groups, endpoints, associations, administration: admin };
      if (Buffer.byteLength(JSON.stringify(snapshot)) > maxSnapshot) return fail();
      return snapshot;
    }
    // Two independent observations. Only validated undated account balance-date
    // volatility may differ; all dated records and remaining fields stay exact.
    const first = await scan(), second = await scan();
    if (!sameBatchSnapshot(first, second) || await identity() !== userId) return fail();
    // The legacy disposable evidence keeps its original token-bound identity.
    // Production records use a distinct namespace and the independently
    // authenticated user/administration, not the rotating PAT. The route must
    // still bind transient review permissions to the authenticated session.
    const owner = ownerFor(userId, second.userGroupId);
    return { owner, snapshot: second };
  }
  return { collect, authenticate, read: async (owner: string, request: ExpandedRequest) => { const result = await collect(request); if (result.owner !== owner) return fail(); return result.snapshot; } };
}
