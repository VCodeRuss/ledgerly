import type { Page } from "./mappers/read";

type Identified = { id: string };
type FetchPage<T> = (page: number, signal?: AbortSignal) => Promise<Page<T>>;
type JournalGroup = Identified & { title?: string | null; splits: { journalId: string | null }[] };
type Options = { signal?: AbortSignal; maxPages?: number; maxItems?: number };
type Failure = "metadata" | "duplicate" | "limit" | "read";
const incompleteMessage = "Could not load the complete list. Refresh or narrow the selection before continuing.";
class PaginationError extends Error {
  constructor(readonly reason: Exclude<Failure, "read">) { super(incompleteMessage); }
}
export type CompletePages<T> = { complete: true; items: T[] } | { complete: false; items: T[]; reason: Failure; error: unknown };

// Validate metadata against the requested page, not the server's next URL.
// Empty collections may advertise either zero or one total page.
function validatePage<T extends Identified>(result: Page<T>, page: number, previous?: Page<T>["pagination"], journalCount?: number) {
  const p = result.pagination;
  if (![p.total, p.count, p.perPage, p.currentPage, p.totalPages].every(Number.isSafeInteger) ||
      p.total < 0 || p.count < 0 || p.perPage < 1 || p.currentPage !== page || (p.count !== result.items.length && p.count !== journalCount) ||
      (p.total === 0 ? (page !== 1 || p.count !== 0 || (p.totalPages !== 0 && p.totalPages !== 1)) :
        (p.totalPages !== Math.ceil(p.total / p.perPage) || page > p.totalPages || (journalCount === undefined ? p.count !== Math.min(p.perPage, p.total - (page - 1) * p.perPage) : (result.items.length < 1 || result.items.length > p.perPage || journalCount > p.total)))) ||
      (previous && (p.total !== previous.total || p.perPage !== previous.perPage || p.totalPages !== previous.totalPages))) {
    throw new PaginationError("metadata");
  }
}
function checkIds<T extends Identified>(items: T[], seen: Set<string>) {
  for (const item of items) {
    if (typeof item.id !== "string" || !item.id || seen.has(item.id)) throw new PaginationError("duplicate");
    seen.add(item.id);
  }
}
async function* validatedPages<T extends Identified>(fetchPage: FetchPage<T>, { signal, maxPages = 200, maxItems = 10_000 }: Options = {}) {
  if (!Number.isSafeInteger(maxPages) || maxPages < 1 || !Number.isSafeInteger(maxItems) || maxItems < 1) throw new PaginationError("limit");
  let previous: Page<T>["pagination"] | undefined;
  const seen = new Set<string>();
  for (let page = 1; page <= maxPages; page++) {
    signal?.throwIfAborted();
    const result = await fetchPage(page, signal);
    signal?.throwIfAborted();
    validatePage(result, page, previous);
    if (seen.size + result.items.length > maxItems) throw new PaginationError("limit");
    checkIds(result.items, seen);
    previous = result.pagination;
    yield result.items;
    if (page >= previous.totalPages) return;
  }
  throw new PaginationError("limit");
}

/** Partial results are explicitly marked; never use them for totals, options or writes. */
export async function collectPages<T extends Identified>(fetchPage: FetchPage<T>, options: Options = {}): Promise<CompletePages<T>> {
  const items: T[] = [];
  try {
    for await (const rows of validatedPages(fetchPage, options)) for (const item of rows) items.push(item);
    options.signal?.throwIfAborted();
    return { complete: true, items };
  } catch (error) {
    options.signal?.throwIfAborted();
    if (error instanceof Error && error.name === "AbortError") throw error;
    return { complete: false, items, reason: error instanceof PaginationError ? error.reason : "read", error };
  }
}

/** Complete-data callers fail closed. Preserve HTTP/authentication errors from the reader. */
export async function requireCompletePages<T extends Identified>(fetchPage: FetchPage<T>, options: Options = {}): Promise<T[]> {
  const result = await collectPages(fetchPage, options);
  if (!result.complete) throw result.error;
  return result.items;
}

/** Existing historical account lookup may stop once the unique requested ID is found. */
export async function findPageItem<T extends Identified>(fetchPage: FetchPage<T>, match: (item: T) => boolean, options: Options = {}): Promise<T | undefined> {
  for await (const rows of validatedPages(fetchPage, options)) {
    const item = rows.find(match);
    if (item) return item;
  }
}

/** Rule preview endpoint has no reviewed paging contract; do not run a partial preview. */
export function isCompleteSinglePage<T extends Identified>(result: Page<T>): boolean {
  try {
    validatePage(result, 1);
    checkIds(result.items, new Set());
    return result.pagination.totalPages <= 1 && result.items.length === result.pagination.total;
  } catch { return false; }
}

/** For operations with no reviewed page query parameter, reject an incomplete response. */
export function requireCompleteSinglePage<T extends Identified>(result: Page<T>): T[] {
  if (!isCompleteSinglePage(result)) throw new PaginationError("metadata");
  return result.items;
}

/** Firefly 6.7.8 /transactions reports journal totals and may split a group
 * across pages. Only disjoint cross-page fragments are allowed; repeated
 * groups require an authoritative detail read with matching membership/title.
 * Use only for this reviewed endpoint, not search or other lists. */
export async function requireCompleteTransactionPages<T extends JournalGroup>(fetchPage: FetchPage<T>, { signal, maxPages = 200, maxItems = 10_000, fetchGroup }: Options & { fetchGroup?: (id: string, signal?: AbortSignal) => Promise<T> } = {}): Promise<T[]> {
  if (!Number.isSafeInteger(maxPages) || maxPages < 1 || !Number.isSafeInteger(maxItems) || maxItems < 1) throw new PaginationError("limit");
  const groups = new Map<string, T>(), fragmented = new Set<string>(), journals = new Set<string>();
  let previous: Page<T>["pagination"] | undefined;
  for (let page = 1; page <= maxPages; page++) {
    signal?.throwIfAborted();
    const result = await fetchPage(page, signal);
    signal?.throwIfAborted();
    const pageJournals: Identified[] = [];
    for (const group of result.items) {
      if (!Array.isArray(group.splits) || !group.splits.length) throw new PaginationError("metadata");
      for (const split of group.splits) {
        if (pageJournals.length + journals.size >= maxItems) throw new PaginationError("limit");
        if (typeof split.journalId !== "string" || !split.journalId.trim()) throw new PaginationError("duplicate");
        pageJournals.push({ id: split.journalId });
      }
    }
    validatePage(result, page, previous, pageJournals.length);
    if (result.pagination.total > maxItems || result.pagination.totalPages > maxPages) throw new PaginationError("limit");
    checkIds(result.items, new Set()); // Same-page duplicate groups remain invalid.
    checkIds(pageJournals, journals); // Never silently deduplicate journals.
    for (const item of result.items) {
      const existing = groups.get(item.id);
      if (!existing) groups.set(item.id, item);
      else {
        if (!fetchGroup || existing.title !== item.title) throw new PaginationError("duplicate");
        fragmented.add(item.id);
        groups.set(item.id, { ...existing, splits: [...existing.splits, ...item.splits] });
      }
    }
    previous = result.pagination;
    if (journals.size > previous.total) throw new PaginationError("metadata");
    if (page >= previous.totalPages) {
      if (journals.size !== previous.total) throw new PaginationError("metadata");
      for (const id of fragmented) {
        signal?.throwIfAborted();
        const detail = await fetchGroup!(id, signal);
        signal?.throwIfAborted();
        const merged = groups.get(id)!;
        if (detail.id !== id || detail.title !== merged.title || !Array.isArray(detail.splits) || detail.splits.length !== merged.splits.length) throw new PaginationError("metadata");
        const remaining = new Set(merged.splits.map(split => split.journalId));
        for (const split of detail.splits) if (!remaining.delete(split.journalId)) throw new PaginationError("duplicate");
        if (remaining.size) throw new PaginationError("metadata");
        // Use the authoritative detail's ordering and current fields, not a
        // synthesized order from page fragments. This is not a snapshot lock.
        groups.set(id, detail);
      }
      return [...groups.values()];
    }
  }
  throw new PaginationError("limit");
}
