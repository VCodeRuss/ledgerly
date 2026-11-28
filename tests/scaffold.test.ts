import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";
import { server } from "@/mocks/server";

describe("T0.1 scaffold", () => {
  it("merges conflicting Tailwind classes and conditional classes", () => {
    expect(cn("px-2", "px-4", { hidden: false, block: true })).toBe("px-4 block");
  });

  it("intercepts HTTP requests without an external server", async () => {
    // Reserved domain: this is only a tooling smoke test, not a Firefly III endpoint.
    const url = "https://ledgerly.invalid/scaffold";
    server.use(http.get(url, () => HttpResponse.json({ ready: true })));

    const response = await fetch(url);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ready: true });
  });
});
