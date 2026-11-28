import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../components/features/dashboard/dashboard-view.tsx", import.meta.url), "utf8");
const shell = readFileSync(new URL("../components/features/shell/app-shell.tsx", import.meta.url), "utf8");

describe("Dashboard rendering safeguards", () => {
  it("displays the exact formatted balance instead of scheduling a count-up", () => {
    expect(source).toContain('<Value entry={entry} size="hero"/>');
    expect(source).not.toContain("requestAnimationFrame(");
  });
  it("reserves history space before the summary and while history is loading", () => {
    expect(source).toContain("<WorthLoading/><div");
    expect(source).toContain("if(q.isPending)return <HistoryLoading/>;");
    expect(source.match(/min-h-\[236px\][^"\n]*sm:min-h-\[252px\]/g)).toHaveLength(2);
  });
  it("keeps the currency control in the initial layout", () => {
    expect(source).toContain('className="w-28 shrink-0"><Select');
    expect(source).toContain("disabled={!choices.length}");
  });
  it("does not eagerly prefetch other screens from the dashboard or navigation", () => {
    for (const text of [source, shell]) {
      const links = text.match(/<Link\b[^>]*>/g) ?? [];
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) expect(link).toContain("prefetch={false}");
    }
  });
});
