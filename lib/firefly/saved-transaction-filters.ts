import { emptyFilters, filterError, type Filters } from "./transactions-model";

export type SavedTransactionFilter = { name: string; filters: Filters };
export const maxSavedFilters = 20;
export function parseSavedFilters(raw: string | null): SavedTransactionFilter[] {
  if (!raw || raw.length > 100_000) return [];
  try {
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows) || rows.length > maxSavedFilters) return [];
    const seen = new Set<string>();
    return rows.flatMap((row): SavedTransactionFilter[] => {
      if (!row || typeof row.name !== "string" || !row.name.trim() || row.name.length > 60 || /[\x00-\x1f\x7f]/.test(row.name) || seen.has(row.name) || !row.filters || typeof row.filters !== "object") return [];
      const f = { ...emptyFilters };
      for (const key of Object.keys(emptyFilters) as (keyof Filters)[]) {
        if (typeof row.filters[key] !== "string") return [];
        Object.assign(f, { [key]: row.filters[key] });
      }
      if (filterError(f)) return [];
      seen.add(row.name);
      return [{name:row.name,filters:f}];
    });
  } catch { return []; }
}
export function addSavedFilter(rows: SavedTransactionFilter[], name: string, filters: Filters): SavedTransactionFilter[] {
  const entry = {name:name.trim(),filters:{...filters}};
  if (rows.length >= maxSavedFilters || rows.some(r=>r.name===entry.name) || parseSavedFilters(JSON.stringify([entry])).length!==1) throw new Error("Choose a unique filter name of up to 60 characters and valid filters. Up to 20 filters can be saved.");
  return [...rows,entry];
}
