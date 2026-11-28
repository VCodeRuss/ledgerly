import type { components } from "../generated/schema";

type Schemas = components["schemas"];
type ReadName = "AccountRead" | "TransactionRead" | "BudgetRead" | "BudgetLimitRead" | "BillRead" | "PiggyBankRead" | "CurrencyRead" | "CategoryRead" | "TagRead";
type Fields<T> = Partial<Record<keyof T, unknown>>;

export function record(value: unknown, field = "object"): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new TypeError(`Invalid ${field}`);
  return value as Record<string, unknown>;
}
export function fields<K extends keyof Schemas>(value: unknown): Fields<Schemas[K]> {
  return record(value) as Fields<Schemas[K]>;
}
export function text(value: unknown, field = "text"): string {
  if (typeof value !== "string") throw new TypeError(`Invalid ${field}`);
  return value;
}
export function optionalText(value: unknown): string | null { return value == null ? null : text(value); }
export function optionalBool(value: unknown): boolean | null {
  if (value == null) return null;
  if (typeof value !== "boolean") throw new TypeError("Invalid boolean");
  return value;
}
export function integer(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new TypeError("Invalid nonnegative integer");
  return value;
}
export function optionalInteger(value: unknown): number | null { return value == null ? null : integer(value); }
export function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new TypeError("Invalid array");
  return value;
}
export function optionalArray<T>(value: unknown, map: (item: unknown) => T): T[] | null {
  return value == null ? null : array(value).map(map);
}
export function resource<K extends ReadName>(value: unknown, expected: string): { id: string; attributes: Fields<Schemas[K]["attributes"]> } {
  const raw = record(value, "resource");
  if (raw.type !== expected) throw new TypeError(`Expected ${expected} resource`);
  const id = text(raw.id, "resource ID");
  if (!id) throw new TypeError("Empty resource ID");
  return { id, attributes: record(raw.attributes, "attributes") as Fields<Schemas[K]["attributes"]> };
}

export interface Page<T> {
  items: T[];
  pagination: { total: number; count: number; perPage: number; currentPage: number; totalPages: number };
}
export function mapPage<T>(value: unknown, mapper: (raw: unknown) => T): Page<T> {
  const root = record(value);
  const p = record(record(root.meta, "meta").pagination, "pagination");
  return { items: array(root.data).map(mapper), pagination: {
    total: integer(p.total), count: integer(p.count), perPage: integer(p.per_page), currentPage: integer(p.current_page), totalPages: integer(p.total_pages),
  } };
}
export function mapSingle<T>(value: unknown, mapper: (raw: unknown) => T): T { return mapper(record(value).data); }

