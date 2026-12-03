import { isAbsolute } from "node:path";
import { validDay, shiftDay } from "./calendar-date";
export const batchId = (v: unknown): v is string => typeof v === "string" && /^[1-9]\d{0,15}$/.test(v);
export const batchUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
export function batchTestScope(env: Record<string, string | undefined>, base: string) {
  if (env.DEMO === "1" || env.LEDGERLY_BATCH_DISPOSABLE !== "1" || base !== "http://localhost:18080") return null;
  const accountId = env.LEDGERLY_BATCH_ACCOUNT, userId = env.LEDGERLY_BATCH_USER, userGroupId = env.LEDGERLY_BATCH_ADMIN;
  const prefix = env.LEDGERLY_BATCH_PREFIX, directory = env.LEDGERLY_BATCH_DIRECTORY, storeId = env.LEDGERLY_BATCH_STORE_ID;
  const start = env.LEDGERLY_BATCH_START, end = env.LEDGERLY_BATCH_END;
  const groups = env.LEDGERLY_BATCH_GROUPS?.split(","), endpoints = env.LEDGERLY_BATCH_ENDPOINTS?.split(",");
  const secret = env.LEDGERLY_BATCH_STORE_SECRET, sessionSecret = env.LEDGERLY_SESSION_SECRET;
  const hex = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
  const ids = (v: string[] | undefined, max: number): v is string[] => !!v && v.length > 0 && v.length <= max && v.every(batchId) && new Set(v).size === v.length;
  if (!batchId(accountId) || !batchId(userId) || !batchId(userGroupId) || !prefix || !/^Parity M35 [a-f0-9]{12} $/.test(prefix) || !directory || !isAbsolute(directory) || !batchUuid(storeId) || !hex(secret) || !hex(sessionSecret) || secret === sessionSecret || !ids(groups, 50) || !ids(endpoints, 200) || !endpoints.includes(accountId) || !start || !end || !validDay(start) || !validDay(end) || start < "1970-01-04" || start >= end || end >= shiftDay(new Date().toISOString().slice(0,10), -1)) return null;
  return { accountId, userId, userGroupId, prefix, groups, endpoints, range: { start, end }, today: shiftDay(end, 1), store: { directory, storeId, secret }, sessionSecret };
}
export type BatchTestScope = NonNullable<ReturnType<typeof batchTestScope>>;
