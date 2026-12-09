import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { allowedHost, appOriginFor, normalizeBase, resolveBase, sameOrigin } from "@/lib/firefly/config";
import { seal, unseal, sessionMaxAge } from "@/lib/firefly/session-crypto";
import { validateConnection } from "@/lib/firefly/connection";
import { allowedOperation, fetchAbout, forward, normalizedPath } from "@/lib/firefly/proxy";

const base = "http://firefly:8080";
const token = "fixture-token-only";
const auth = { base, token };
beforeEach(() => {
  vi.stubEnv("FIREFLY_URL", base);
  vi.stubEnv("FIREFLY_PUBLIC_URL", "http://localhost:8080");
  vi.stubEnv("LEDGERLY_ORIGIN", "http://localhost:3000");
  vi.stubEnv("LEDGERLY_SESSION_SECRET", "ab".repeat(32));
});
afterEach(() => vi.unstubAllEnvs());

function about(version = "6.7.8") {
  return HttpResponse.json({ data: { version, api_version: version } });
}
function mockConnection(version = "6.7.8") {
  server.use(
    http.get(`${base}/api/v1/about`, ({ request }) => {
      if (request.headers.get("authorization") !== `Bearer ${token}`) return HttpResponse.json({ message: "Unauthenticated" }, { status: 401 });
      return about(version);
    }),
    http.get(`${base}/api/v1/about/user`, ({ request }) => {
      if (request.headers.get("authorization") !== `Bearer ${token}`) return HttpResponse.json({ message: "Unauthenticated" }, { status: 401 });
      return HttpResponse.json({ data: { id: "1", type: "users", attributes: {} } });
    }),
  );
}

describe("T0.3 API layer", () => {
  it("normalizes an allowed base and maps the public alias to Docker", () => {
    expect(normalizeBase("http://localhost:8080/")).toBe("http://localhost:8080");
    expect(resolveBase("http://localhost:8080")).toBe(base);
    expect(() => resolveBase("http://localhost:8081")).toThrow(/not configured/);
    expect(() => normalizeBase("http://localhost:8080/api/v1")).toThrow(/valid Firefly/);
  });
  it("requires the configured browser origin on writes", () => {
    expect(appOriginFor(new Request("http://localhost:3000/", { headers: { Host: "localhost:3000" } }))).toBe("http://localhost:3000");
    expect(allowedHost(new Request("http://localhost:3000/", { headers: { Host: "localhost:3000" } }))).toBe(true);
    expect(allowedHost(new Request("http://localhost:3000/", { headers: { Host: "evil.invalid" } }))).toBe(false);
    expect(sameOrigin(new Request("http://localhost:3000/api/session/connect", { headers: { Host: "localhost:3000", Origin: "http://localhost:3000" } }))).toBe(true);
    expect(sameOrigin(new Request("http://localhost:3000/api/session/connect", { headers: { Host: "localhost:3000", Origin: "http://evil.invalid" } }))).toBe(false);
    expect(sameOrigin(new Request("http://localhost:3000/api/session/connect", { headers: { Host: "localhost:3000" } }))).toBe(false);
  });
  it("accepts every listed LEDGERLY_ORIGIN with a per-host cross-origin check", () => {
    vi.stubEnv("LEDGERLY_ORIGIN", "https://ledgerly.example.com,http://localhost:3000");
    for (const origin of ["https://ledgerly.example.com", "http://localhost:3000"]) {
      const host = new URL(origin).host;
      expect(allowedHost(new Request(`${origin}/`, { headers: { Host: host } }))).toBe(true);
      expect(sameOrigin(new Request(`${origin}/api/session/connect`, { headers: { Host: host, Origin: origin } }))).toBe(true);
      expect(sameOrigin(new Request(`${origin}/api/session/connect`, { headers: { Host: host, Origin: "http://evil.invalid" } }))).toBe(false);
    }
    expect(allowedHost(new Request("https://ledgerly.example.com/", { headers: { Host: "ledgerly.example.com:8443" } }))).toBe(false);
  });
  it("rejects a different configured origin and ignores forwarding headers", () => {
    vi.stubEnv("LEDGERLY_ORIGIN", "https://ledgerly.example.com,http://localhost:3000");
    const make = (host: string, origin: string, extra: Record<string, string> = {}) => new Request("http://internal.invalid/api/session/connect", { headers: { Host: host, Origin: origin, ...extra } });
    expect(sameOrigin(make("localhost:3000", "https://ledgerly.example.com", { "X-Forwarded-Host": "ledgerly.example.com", "X-Forwarded-Proto": "https", Forwarded: "host=ledgerly.example.com;proto=https" }))).toBe(false);
    expect(sameOrigin(make("ledgerly.example.com", "http://localhost:3000"))).toBe(false);
    expect(sameOrigin(make("ledgerly.example.com", "https://ledgerly.example.com", { "Sec-Fetch-Site": "cross-site" }))).toBe(false);
    expect(allowedHost(make("evil.invalid", "https://ledgerly.example.com", { "X-Forwarded-Host": "ledgerly.example.com" }))).toBe(false);
    expect(allowedHost(make("ledgerly.example.com,localhost:3000", "https://ledgerly.example.com"))).toBe(false);
    expect(allowedHost(new Request("https://ledgerly.example.com"))).toBe(false);
    expect(sameOrigin(make("LEDGERLY.EXAMPLE.COM", "https://ledgerly.example.com"))).toBe(true);
  });
  it.each([
    "http://localhost:3000,https://localhost:3000", "https://localhost:443,http://localhost:80",
    "https://example.com,http://remote.example.com", "https://example.com,", "https://example.com,,https://other.example.com",
    "https://example.com,https://other.example.com/path", "https://example.com/a/..", "https://example.com?", "https://example.com#",
    "https://user:pass@example.com", "https://example.com:99999", "https://example.com\\evil.invalid",
    "https://example.com,%20https://other.example.com", "https://example.com,   ", "https://example.com:",
  ])("fails closed for an invalid or ambiguous entire origin list: %s", (value) => {
    vi.stubEnv("LEDGERLY_ORIGIN", value);
    const req = new Request("https://example.com", { headers: { Host: "example.com", Origin: "https://example.com" } });
    expect(allowedHost(req)).toBe(false);
    expect(sameOrigin(req)).toBe(false);
    expect(() => appOriginFor(req)).toThrow();
  });
  it("accepts whitespace, duplicate normalized origins, explicit ports and IPv6 loopback", () => {
    vi.stubEnv("LEDGERLY_ORIGIN", " https://example.com:443/, https://example.com , http://[::1]:3000, https://example.com:8443 ");
    for (const origin of ["https://example.com", "http://[::1]:3000", "https://example.com:8443"]) {
      const req = new Request(origin, { headers: { Host: new URL(origin).host, Origin: origin } });
      expect(appOriginFor(req)).toBe(origin);
      expect(sameOrigin(req)).toBe(true);
    }
  });
  it("encrypts, authenticates and expires session credentials", () => {
    const now = 1000;
    const cookie = seal(auth, now);
    expect(cookie).not.toContain(token);
    expect(seal(auth, now)).not.toBe(cookie);
    expect(unseal(cookie, now)).toEqual(auth);
    expect(unseal(cookie, now + sessionMaxAge * 1000)).toBeNull();
    const tampered = (cookie[0] === "A" ? "B" : "A") + cookie.slice(1);
    expect(unseal(tampered, now)).toBeNull();
  });
  it("validates both connection endpoints with a real-shaped response", async () => {
    mockConnection();
    await expect(validateConnection(auth)).resolves.toEqual({ version: "6.7.8", userId: "1", warning: false });
  });
  it("classifies invalid token", async () => {
    mockConnection();
    await expect(validateConnection({ ...auth, token: "bad-token" })).rejects.toMatchObject({ code: "invalid_token" });
  });
  it("classifies unreachable servers", async () => {
    server.use(http.get(`${base}/api/v1/about`, () => HttpResponse.error()));
    await expect(validateConnection(auth)).rejects.toMatchObject({ code: "unreachable" });
  });
  it("classifies wrong API servers", async () => {
    server.use(http.get(`${base}/api/v1/about`, () => new HttpResponse("not Firefly", { status: 404 })));
    await expect(validateConnection(auth)).rejects.toMatchObject({ code: "wrong_server" });
  });
  it("rejects other major versions and warns for an untested v6 version", async () => {
    mockConnection("5.8.0");
    await expect(validateConnection(auth)).rejects.toMatchObject({ code: "unsupported_version" });
    mockConnection("6.7.9");
    await expect(validateConnection(auth)).resolves.toMatchObject({ warning: true });
  });
  it("allows schema operations but blocks traversal and administrative paths", () => {
    expect(normalizedPath(["v1", "accounts"])).toEqual(["accounts"]);
    expect(normalizedPath(["accounts", ".."])).toBeNull();
    expect(normalizedPath(["accounts", "%2e%2e"])).toBeNull();
    expect(allowedOperation(["accounts"], "GET")).toBe(true);
    expect(allowedOperation(["transactions"], "POST")).toBe(true);
    expect(allowedOperation(["users"], "GET")).toBe(false);
    expect(allowedOperation(["about"], "DELETE")).toBe(false);
  });
  it("forwards validation error status and body without forwarding cookies", async () => {
    // Valid at Ledgerly's proxy boundary, but Firefly can reject a missing account.
    const body = JSON.stringify({
      transactions: [{ type: "withdrawal", date: "2025-02-02T12:00:00+08:00", amount: "10.00", description: "Synthetic", currency_code: "PHP", source_id: "999999", destination_name: "Test shop" }],
      apply_rules: false, fire_webhooks: false, error_if_duplicate_hash: true,
    });
    const payload = '{"message":"Invalid source account","errors":{"transactions.0.source_id":["Account not found"]}}';
    const received = vi.fn();
    server.use(http.post(`${base}/api/v1/transactions`, async ({ request }) => {
      received();
      expect(request.headers.get("authorization")).toBe(`Bearer ${token}`);
      expect(request.headers.get("cookie")).toBeNull();
      expect(await request.text()).toBe(body);
      return new HttpResponse(payload, { status: 422, headers: { "Content-Type": "application/json", "Set-Cookie": "upstream=secret" } });
    }));
    const result = await forward(new Request("http://localhost:3000/api/ff/transactions", { method: "POST", headers: { "Content-Type": "application/json", Cookie: "local=secret" }, body }), ["transactions"], auth);
    expect(result.status).toBe(422);
    expect(received).toHaveBeenCalledTimes(1);
    expect(await result.text()).toBe(payload);
    expect(result.headers.get("set-cookie")).toBeNull();
    expect(result.headers.get("cache-control")).toContain("no-store");
  });
  it("deduplicates successful system metadata for the same credential key", async () => {
    const send = vi.fn(async () => Response.json({ data: { version: "6.7.8" } }));
    const [a, b] = await Promise.all([fetchAbout("test-key", send), fetchAbout("test-key", send)]);
    expect(await a.json()).toEqual(await b.json());
    expect(send).toHaveBeenCalledTimes(1);
    await fetchAbout("different-key", send);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
