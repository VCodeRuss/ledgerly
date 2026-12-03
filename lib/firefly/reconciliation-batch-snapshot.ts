import { shiftDay, validDay } from "./calendar-date";
import type { ExpandedSnapshot } from "./reconciliation-expanded-plan";

// Financial evidence and stored digests remain exact; only comparison of
// independently collected snapshots tolerates validated undated timestamp drift.
const stamp = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(v) && validDay(v.slice(0, 10)) && Number.isFinite(Date.parse(v));
// Same narrow field exception as M3.2, with complete dated evidence required.
function canonical(v: unknown): unknown {
  if (v === null || typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) return v;
  if (Array.isArray(v)) return Array.from(v, canonical);
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    const row = v as Record<string, unknown>;
    return Object.fromEntries(Object.keys(row).sort().map(k => [k, canonical(row[k])]));
  }
  throw new Error("Invalid reconciliation evidence");
}
const same = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
function validDated(value: unknown, id: string, day: string) {
  if (!value || typeof value !== "object") return false;
  const row = value as { id?: unknown; attributes?: Record<string, unknown> };
  const date = row.attributes?.current_balance_date;
  return row.id === id && stamp(date) && date.slice(0, 10) === day && typeof row.attributes?.current_balance === "string" && /^-?\d+(?:\.\d+)?$/.test(row.attributes.current_balance);
}
export function sameBatchSnapshot(a: ExpandedSnapshot, b: ExpandedSnapshot): boolean {
  try {
    if (same(a, b)) return true;
    if (a.complete !== true || b.complete !== true) return false;
    const { endpoints: left, ...restA } = a, { endpoints: right, ...restB } = b;
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length || !same(restA, restB)) return false;
    for (let i = 0; i < left.length; i++) {
      const l = left[i], r = right[i];
      if (same(l, r)) continue;
      if (!stamp(l.attributes.current_balance_date) || !stamp(r.attributes.current_balance_date)) return false;
      // Both actual reader snapshots retain the full opening and closing
      // account resources. Never permit an exception without that evidence.
      for (const e of [l, r]) {
        if (!("dated" in e) || !Array.isArray(e.dated) || e.dated.length !== 2 || !validDated(e.dated[0], e.id, shiftDay(a.range.start, -1)) || !validDated(e.dated[1], e.id, a.range.end)) return false;
      }
      const lc = structuredClone(l), rc = structuredClone(r);
      delete lc.attributes.current_balance_date;
      delete rc.attributes.current_balance_date;
      if (!same(lc, rc)) return false;
    }
    return true;
  } catch { return false; }
}
