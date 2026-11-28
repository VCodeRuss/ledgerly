import { afterEach, describe, expect, it, vi } from "vitest";
import { dataImporterUrl } from "@/lib/firefly/config";

afterEach(() => vi.unstubAllEnvs());

describe("Data Importer configuration", () => {
  it("hides the optional link by default", () => {
    vi.stubEnv("DATA_IMPORTER_URL", undefined);
    expect(dataImporterUrl()).toBeNull();
    expect(dataImporterUrl("")).toBeNull();
  });
  it("accepts a browser-facing HTTP or HTTPS URL without fetching it", () => {
    expect(dataImporterUrl("http://localhost:8081")).toBe("http://localhost:8081/");
    vi.stubEnv("DATA_IMPORTER_URL", "https://importer.example.invalid/import/");
    expect(dataImporterUrl()).toBe("https://importer.example.invalid/import/");
  });
  it.each([
    "javascript:alert(1)", "data:text/html,hello", "//example.invalid", "not a URL",
    "https://user:password@example.invalid/", "https://example.invalid/?token=placeholder",
    "https://example.invalid/#secret", "https://example.invalid/?", "https:example.invalid", "https://example.invalid/a b", "https://example.invalid\\path",
  ])("rejects an unsafe or secret-bearing link: %s", (value) => {
    expect(dataImporterUrl(value)).toBeNull();
  });
});
