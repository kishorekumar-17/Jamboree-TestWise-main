import { describe, expect, it } from "vitest";
import { docRefs, normalizeSupportDocs } from "../src/lib/integrations/support-docs";

describe("normalizeSupportDocs (Vista Helper response shapes)", () => {
  it("reads a plain list of documents", () => {
    expect(
      normalizeSupportDocs([
        { title: "Exporting a grid", content: "Click Export…", url: "https://help/export" },
        { name: "Filters", text: "Use the filter icon" },
      ]),
    ).toEqual([
      { title: "Exporting a grid", content: "Click Export…", source: "https://help/export" },
      { title: "Filters", content: "Use the filter icon" },
    ]);
  });

  it("reads an answer plus wrapped sources with metadata", () => {
    const docs = normalizeSupportDocs({
      answer: "Use Export > Excel.",
      sources: [{ page_content: "Step 1…", metadata: { title: "Export guide", source: "export.md" } }],
    });
    expect(docs).toEqual([
      { title: "Vista Helper answer", content: "Use Export > Excel." },
      { title: "Export guide", content: "Step 1…", source: "export.md" },
    ]);
  });

  it("reads nested data wrappers and bare strings", () => {
    expect(normalizeSupportDocs({ data: { results: [{ snippet: "hi", heading: "H" }] } })).toEqual([
      { title: "H", content: "hi" },
    ]);
    expect(normalizeSupportDocs("Just text")).toEqual([{ title: "Vista Helper", content: "Just text" }]);
    expect(normalizeSupportDocs({ unrelated: 1 })).toEqual([]);
  });

  it("clips very long content", () => {
    const [doc] = normalizeSupportDocs([{ content: "x".repeat(5000) }]);
    expect(doc.content.length).toBeLessThanOrEqual(3001);
  });

  it("formats citations", () => {
    expect(docRefs([{ title: "A", content: "", source: "a.md" }, { title: "B", content: "" }])).toEqual([
      "A (a.md)",
      "B",
    ]);
  });
});
