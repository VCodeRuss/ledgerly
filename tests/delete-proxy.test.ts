import { describe, expect, it, vi } from "vitest";
import { forward } from "@/lib/firefly/proxy";

const auth = { base: "http://firefly:8080", token: "fixture-token-only" };
const url = "http://localhost:3000/api/ff/transactions/34";
const path = ["transactions", "34"];

describe("Bodyless transaction deletion", () => {
  it("forwards DELETE with no body and preserves a 204 response", async () => {
    const send = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    try {
      const result = await forward(new Request(url, { method: "DELETE" }), path, auth);
      expect(result.status).toBe(204);
      expect(await result.text()).toBe("");
      expect(send).toHaveBeenCalledTimes(1);
      const [target, init] = send.mock.calls[0];
      expect(target).toBe(`${auth.base}/api/v1/transactions/34`);
      expect(init?.method).toBe("DELETE");
      expect(init?.body).toBeUndefined();
      expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${auth.token}`);
    } finally { send.mockRestore(); }
  });
  it("forwards DELETE with a zero-byte stream and no content type", async () => {
    const init: RequestInit & { duplex: "half" } = {
      method: "DELETE",
      body: new ReadableStream<Uint8Array>({ start(controller) { controller.close(); } }),
      duplex: "half",
    };
    const request = new Request(url, init);
    expect(request.body).not.toBeNull();
    expect(request.headers.get("content-type")).toBeNull();
    const send = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    try {
      const result = await forward(request, path, auth);
      expect(result.status).toBe(204);
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0][1]?.body).toBeUndefined();
    } finally { send.mockRestore(); }
  });
  it("rejects non-empty non-JSON writes before forwarding", async () => {
    const send = vi.spyOn(globalThis, "fetch");
    try {
      for (const method of ["DELETE", "POST", "PUT"]) {
        const result = await forward(new Request(url, { method, body: "not JSON" }), path, auth);
        expect(result.status).toBe(415);
      }
      expect(send).not.toHaveBeenCalled();
    } finally { send.mockRestore(); }
  });
});
