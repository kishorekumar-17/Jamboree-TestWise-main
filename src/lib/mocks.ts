import type {
  IngestResult,
  PublishResult,
  PullRequestDiff,
  Scenario,
  ScopeProposal,
  TestCase,
} from "./domain";
import type { HelpDocChunk } from "./helpdocs";
import { analyzeImpact } from "./impact";

/** Built-in sample data so the full workflow runs with no credentials (USE_MOCKS=true). */

export function mockIngest(adoId: number): IngestResult {
  const ref = {
    owner: "sample-org",
    repo: "sample-app",
    number: 482,
    url: "https://github.com/sample-org/sample-app/pull/482",
  };

  const pullRequests: PullRequestDiff[] = [
    {
      ref,
      title: "Fix: grid export drops rows when a filter is applied",
      files: [
        { path: "src/grid/export/exportRows.ts", status: "modified", additions: 42, deletions: 18 },
        { path: "src/grid/export/exportToExcel.ts", status: "modified", additions: 15, deletions: 4 },
        { path: "src/grid/filters/applyFilters.ts", status: "modified", additions: 9, deletions: 3 },
        { path: "src/reports/summaryReport.ts", status: "modified", additions: 6, deletions: 2 },
      ],
    },
  ];

  return {
    workItem: {
      id: adoId,
      type: "Bug",
      title: "Export to Excel drops rows when a filter is applied",
      description:
        "When a column filter is active on the Invoices grid, 'Export to Excel' exports only the first page of filtered rows instead of all filtered rows.",
      acceptanceCriteria:
        "Exporting with any filter applied includes every row matching the filter. Exporting with no filter is unchanged.",
      devNotes: [
        "Root cause: exportRows paginated the filtered set but never fetched subsequent pages.",
        `Fix in ${ref.url}`,
      ],
      url: `https://dev.azure.com/sample-org/sample-project/_workitems/edit/${adoId}`,
      pullRequests: [ref],
    },
    pullRequests,
    impact: analyzeImpact(pullRequests),
    mocked: true,
  };
}

export function mockScope(args: {
  ingest: IngestResult;
  feedback?: string;
  previous?: Scenario[];
}): ScopeProposal {
  const { ingest, feedback, previous } = args;
  const topModule = ingest.impact[0]?.module ?? "the changed modules";

  const scenarios: Scenario[] = previous?.length
    ? [...previous]
    : [
        {
          id: "S1",
          title: `Verify fix: ${ingest.workItem.title}`,
          category: "functional",
          rationale: "Direct check of the ticket's acceptance criteria.",
        },
        {
          id: "S2",
          title: "Export with no filter still returns all rows",
          category: "regression",
          rationale: "Unfiltered export shares the changed code path.",
        },
        {
          id: "S3",
          title: `Regression: behaviour of ${topModule} after the change`,
          category: "regression",
          rationale: "Highest-risk module in the PR impact map.",
        },
        {
          id: "S4",
          title: "Export with a filter that matches zero rows",
          category: "edge",
          rationale: "Boundary case for the paginated fetch.",
        },
        {
          id: "S5",
          title: "Export with multiple combined filters across several pages",
          category: "edge",
          rationale: "Exercises the page-by-page fetch the fix introduced.",
        },
      ];

  if (feedback?.trim()) {
    scenarios.push({
      id: nextId(scenarios),
      title: `Edge case: ${feedback.trim()}`,
      category: "edge",
      rationale: "Added at reviewer request.",
    });
  }

  return {
    ticketIntent: `Fix "${ingest.workItem.title}" so the behaviour matches: ${ingest.workItem.acceptanceCriteria}`,
    scenarios,
  };
}

export function nextId(scenarios: Scenario[]): string {
  const max = scenarios.reduce((m, s) => Math.max(m, Number(s.id.replace(/\D/g, "")) || 0), 0);
  return `S${max + 1}`;
}

export function mockTestCase(scenario: Scenario, docs: HelpDocChunk[]): TestCase {
  return {
    scenarioId: scenario.id,
    title: scenario.title,
    preconditions: "User is signed in and the Invoices grid contains more rows than fit on one page.",
    steps: [
      { action: "Open the Invoices grid.", expected: "The grid loads with the first page of rows." },
      {
        action: "Apply the filter described in this scenario.",
        expected: "The grid shows only rows matching the filter.",
      },
      { action: "Click Export > Export to Excel.", expected: "A file download starts." },
      {
        action: "Open the downloaded file.",
        expected: "The file contains every row matching the filter, not just the first page.",
      },
    ],
    priority: scenario.category === "functional" ? 1 : 2,
    tags: ["testwise", scenario.category],
    helpDocRefs: docs.map((d) => `${d.source} › ${d.heading}`),
  };
}

export function mockPublish(testCases: TestCase[]): PublishResult {
  return {
    mocked: true,
    suiteLinked: true,
    items: testCases.map((tc, i) => ({
      scenarioId: tc.scenarioId,
      title: tc.title,
      workItemId: 900000 + i,
      url: "#",
    })),
  };
}
