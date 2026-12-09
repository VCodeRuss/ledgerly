import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as connect } from "@/app/api/session/connect/route";
import { POST as disconnect } from "@/app/api/session/disconnect/route";
import { credentials, cookieName, cookieOptions } from "@/lib/firefly/session";
import { seal, unseal, sessionMaxAge } from "@/lib/firefly/session-crypto";
const mock = vi.hoisted(() => ({ headers: vi.fn(), cookies: vi.fn(), validate: vi.fn() }));
vi.mock("next/headers", () => ({ headers: mock.headers, cookies: mock.cookies }));
vi.mock("@/lib/firefly/connection", () => ({ validateConnection: mock.validate }));
const local = "http://localhost:3000", secure = "https://ledgerly.example.com";
const auth = { base: "http://firefly:8080", token: "fixture-token-only" };
function request(origin: string, path: string, requestOrigin = origin, extras: Record<string, string> = {}, token = auth.token) {
  return new Request(`http://internal.invalid/api/session/${path}`, {
    method: "POST", headers: { Host: new URL(origin).host, Origin: requestOrigin, "Content-Type": "application/x-www-form-urlencoded", ...extras },
    body: new URLSearchParams({ url: auth.base, token }),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  for (const [k,v] of Object.entries({ LEDGERLY_ORIGIN: `${local},${secure}`, FIREFLY_URL: auth.base, FIREFLY_PUBLIC_URL: auth.base, FIREFLY_TOKEN: "", DEMO: "0", LEDGERLY_SESSION_SECRET: "ab".repeat(32) })) vi.stubEnv(k,v);
  mock.validate.mockResolvedValue({ version: "6.7.8", userId: "1", warning: false });
});
afterEach(() => vi.unstubAllEnvs());
describe("Per-host session selection and route guards", () => {
  it.each([local, secure])("sets and clears the exact per-origin cookie: %s", async origin => {
    const name = origin === secure ? "__Host-ledgerly_session" : "ledgerly_session";
    const response = await connect(request(origin, "connect"));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(origin + "/");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const set = response.headers.get("set-cookie")!;
    expect(set).toMatch(new RegExp(`^${name}=`));
    expect(set).toMatch(/; httponly/i);
    expect(set).toMatch(/; samesite=strict/i);
    expect(set).toMatch(/; path=\//i);
    expect(set).not.toMatch(/; domain=/i);
    expect(/; secure/i.test(set)).toBe(origin === secure);
    expect(unseal(set.split(";")[0].slice(name.length + 1))).toEqual(auth);
    expect(mock.validate).toHaveBeenCalledExactlyOnceWith(auth);
    const logout = await disconnect(request(origin, "disconnect"));
    expect(logout.status).toBe(303);
    expect(logout.headers.get("location")).toBe(origin + "/");
    const clear = logout.headers.get("set-cookie")!;
    expect(clear).toMatch(new RegExp(`^${name}=`));
    expect(clear).toMatch(/; max-age=0/i);
    expect(/; secure/i.test(clear)).toBe(origin === secure);
    expect(clear).not.toMatch(/; domain=/i);
  });
  it.each([local, secure])("does not fall back to the other scheme's cookie: %s", async origin => {
    const other = origin === secure ? local : secure;
    mock.headers.mockResolvedValue(new Headers({ Host: new URL(origin).host, "X-Forwarded-Host": new URL(other).host }));
    const value = seal(auth);
    const get = vi.fn((name: string) => name === cookieName(other) ? { value } : undefined);
    mock.cookies.mockResolvedValue({ get });
    await expect(credentials()).resolves.toBeNull();
    expect(get).toHaveBeenCalledExactlyOnceWith(cookieName(origin));
    get.mockReset();
    get.mockImplementation(name => name === cookieName(origin) ? { value } : undefined);
    await expect(credentials()).resolves.toEqual(auth);
    expect(cookieOptions(origin)).toEqual({ httpOnly: true, sameSite: "strict", secure: origin === secure, path: "/", maxAge: sessionMaxAge });
  });
  it.each([local, secure])("rejects cross-origin login/logout before upstream validation: %s", async origin => {
    const other = origin === secure ? local : secure;
    for (const route of [connect, disconnect]) {
      const response = await route(request(origin, "connect", other, { "X-Forwarded-Host": new URL(other).host, "X-Forwarded-Proto": new URL(other).protocol.slice(0,-1) }));
      expect(response.status).toBe(403);
      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("set-cookie")).toBeNull();
    }
    expect(mock.validate).not.toHaveBeenCalled();
  });
  it("rejects missing and unknown hosts even for managed credentials", async () => {
    vi.stubEnv("FIREFLY_TOKEN", auth.token);
    for (const host of ["", "evil.invalid"]) {
      mock.headers.mockResolvedValue(new Headers({ Host: host, "X-Forwarded-Host": "ledgerly.example.com" }));
      await expect(credentials()).rejects.toThrow();
    }
    expect(mock.cookies).not.toHaveBeenCalled();
  });
  it("preserves managed and demo safeguards", async () => {
    vi.stubEnv("FIREFLY_TOKEN", auth.token);
    mock.headers.mockResolvedValue(new Headers({ Host: "ledgerly.example.com" }));
    await expect(credentials()).resolves.toEqual(auth);
    expect((await connect(request(secure, "connect"))).status).toBe(409);
    expect((await disconnect(request(secure, "disconnect"))).status).toBe(409);
    vi.stubEnv("FIREFLY_TOKEN", ""); vi.stubEnv("DEMO", "1");
    expect((await connect(request(secure, "connect"))).status).toBe(409);
    expect(mock.validate).not.toHaveBeenCalled();
  });
  it("redirects invalid token only to the matched secure origin", async () => {
    const response = await connect(request(secure, "connect", secure, {}, ""));
    expect(response.status).toBe(303);
    const location = new URL(response.headers.get("location")!);
    expect(location.origin).toBe(secure);
    expect(location.searchParams.get("error")).toBe("invalid_token");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(mock.validate).not.toHaveBeenCalled();
  });
});
