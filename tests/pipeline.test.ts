import { describe, expect, it } from "vitest";
import { ensureUniqueIds, nextScenarioId } from "../src/lib/ids";
import { analyzeImpact } from "../src/lib/impact";
import { buildStepsXml, extractPullRequestRefs, stripHtml } from "../src/lib/integrations/ado";
import { pickContextFiles, searchKeywords } from "../src/lib/pipeline/analyze";
import type { PullRequestDiff } from "../src/lib/domain";

const pr = (number: number, files: PullRequestDiff["files"]): PullRequestDiff => ({
  ref: { owner: "acme", repo: "app", number, url: `https://github.com/acme/app/pull/${number}` },
  title: `PR ${number}`,
  files,
});

describe("Azure DevOps helpers", () => {
  it("builds the Test Case steps XML with escaped HTML", () => {
    const xml = buildStepsXml([{ action: "Click <Export>", expected: "File & data" }]);
    expect(xml).toBe(
      '<steps id="0" last="2"><step id="2" type="ValidateStep">' +
        '<parameterizedString isformatted="true">&lt;DIV&gt;&lt;P&gt;Click &amp;lt;Export&amp;gt;&lt;/P&gt;&lt;/DIV&gt;</parameterizedString>' +
        '<parameterizedString isformatted="true">&lt;DIV&gt;&lt;P&gt;File &amp;amp; data&lt;/P&gt;&lt;/DIV&gt;</parameterizedString>' +
        "<description/></step></steps>",
    );
  });

  it("finds GitHub PR links in relations and text, without duplicates", () => {
    const refs = extractPullRequestRefs(
      "https://github.com/acme/app/pull/7\nsee https://github.com/acme/app/pull/7 and https://github.com/acme/lib/pull/12",
    );
    expect(refs.map((r) => `${r.repo}#${r.number}`)).toEqual(["app#7", "lib#12"]);
  });

  it("strips HTML from ticket fields", () => {
    expect(stripHtml("<div>Line&nbsp;1</div><p>Line 2 &amp; more</p>")).toBe("Line 1\nLine 2 & more");
  });
});

describe("analysis helpers", () => {
  it("picks the most-changed source files, skipping lockfiles, assets and removed files", () => {
    const picked = pickContextFiles([
      pr(1, [
        { path: "src/small.ts", status: "modified", additions: 1, deletions: 0 },
        { path: "src/big.ts", status: "modified", additions: 90, deletions: 10 },
        { path: "package-lock.json", status: "modified", additions: 500, deletions: 500 },
        { path: "logo.png", status: "added", additions: 0, deletions: 0 },
        { path: "src/gone.ts", status: "removed", additions: 0, deletions: 40 },
      ]),
    ]);
    expect(picked.map((p) => p.path)).toEqual(["src/big.ts", "src/small.ts"]);
    expect(picked[0].ref).toBe("refs/pull/1/head");
  });

  it("extracts distinctive search keywords from a title", () => {
    expect(searchKeywords("Export to Excel drops rows when a filter is applied")).toEqual([
      "applied",
      "export",
      "filter",
      "excel",
      "drops",
      "rows",
    ]);
  });

  it("groups changed files into modules by risk", () => {
    const impact = analyzeImpact([
      pr(1, [
        { path: "src/grid/a.ts", status: "modified", additions: 150, deletions: 60 },
        { path: "docs/readme.md", status: "modified", additions: 1, deletions: 0 },
      ]),
    ]);
    expect(impact.map((m) => [m.module, m.risk])).toEqual([
      ["src/grid", "high"],
      ["docs", "low"],
    ]);
  });
});

describe("scenario ids", () => {
  it("allocates the next id and repairs duplicates", () => {
    expect(nextScenarioId(["S1", "S4", "X2"])).toBe("S5");
    expect(ensureUniqueIds(["S1", "S1", "", "S2"])).toEqual(["S1", "S3", "S4", "S2"]);
  });
});
