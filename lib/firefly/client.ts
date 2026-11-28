import createClient from "openapi-fetch";
import type { paths } from "./generated/schema";

// Browser-only consumer: all requests go through Ledgerly, never directly to Firefly.
export function createFireflyClient() {
  return createClient<paths>({ baseUrl: "/api/ff", credentials: "same-origin", headers: { Accept: "application/json" } });
}
