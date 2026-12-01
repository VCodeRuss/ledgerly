import { describe, expect, it, vi } from "vitest";
import { forward } from "@/lib/firefly/proxy";

const auth = { base: "http://firefly:8080", token: "fixture-token-only" };
const range = "?start=2026-11-01&end=2026-11-28";
const url = `http://127.0.0.1:3001/api/ff/rules/7/trigger${range}`;
const path = ["rules", "7", "trigger"];

describe("Rule trigger transport", () => {
  it("sends JSON for an empty POST and keeps the selected date range", async () => {
    const send = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    try {
      const response = await forward(new Request(url, { method: "POST" }), path, auth);
      expect(response.status).toBe(204);
      expect(send).toHaveBeenCalledTimes(1);
      const [target, init] = send.mock.calls[0];
      expect(target).toBe(`${auth.base}/api/v1/rules/7/trigger${range}`);
      expect(init?.method).toBe("POST");
      expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
      expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${auth.token}`);
      expect(new TextDecoder().decode(init?.body as ArrayBuffer)).toBe("{}");
    } finally { send.mockRestore(); }
  });
  it("also handles a zero-byte incoming stream", async () => {
    const init: RequestInit & { duplex: "half" } = {
      method: "POST", duplex: "half",
      body: new ReadableStream<Uint8Array>({ start(controller) { controller.close(); } }),
    };
    const send = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    try {
      expect((await forward(new Request(url, init), path, auth)).status).toBe(204);
      expect(new Headers(send.mock.calls[0][1]?.headers).get("content-type")).toBe("application/json");
      expect(new TextDecoder().decode(send.mock.calls[0][1]?.body as ArrayBuffer)).toBe("{}");
    } finally { send.mockRestore(); }
  });
  it("keeps preview GET and bodyless DELETE unchanged", async () => {
    const send = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(null, { status: 204 }));
    try {
      for (const [method, route] of [["GET", ["rules", "7", "test"]], ["DELETE", ["rules", "7"]]] as const) {
        await forward(new Request(`http://127.0.0.1:3001/api/ff/${route.join("/")}${method === "GET" ? range : ""}`, { method }), [...route], auth);
      }
      expect(send).toHaveBeenCalledTimes(2);
      for (const [, init] of send.mock.calls) {
        expect(init?.body).toBeUndefined();
        expect(new Headers(init?.headers).has("content-type")).toBe(false);
      }
    } finally { send.mockRestore(); }
  });
  it("does not bypass non-JSON payload rejection", async () => {
    const send = vi.spyOn(globalThis, "fetch");
    try {
      const response = await forward(new Request(url, { method: "POST", body: "not JSON" }), path, auth);
      expect(response.status).toBe(415);
      expect(send).not.toHaveBeenCalled();
    } finally { send.mockRestore(); }
  });
});
