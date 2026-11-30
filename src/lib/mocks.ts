import type {
  Analysis,
  PullRequestDiff,
  Scenario,
  SummariesResult,
  TestCase,
  TestCasesResult,
  TestType,
  UploadResult,
} from "./domain";
import { nextScenarioId } from "./ids";
import { analyzeImpact } from "./impact";
import { docRefs, type SupportDoc } from "./integrations/support-docs";

/**
 * Built-in sample data so the whole workflow runs with no credentials
 * (USE_MOCKS=true for ADO/GitHub, LLM_PROVIDER=mock for the AI steps).
 */

const SAMPLE_REPO = "sample-org/sample-app";

export function mockAnalysis(workItemId: number): Analysis {
  const ref = {
    owner: "sample-org",
    repo: "sample-app",
    number: 482,
    url: `https://github.com/${SAMPLE_REPO}/pull/482`,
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
      id: workItemId,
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
      url: `https://dev.azure.com/sample-org/sample-project/_workitems/edit/${workItemId}`,
      pullRequests: [ref],
    },
    pullRequests,
    impact: analyzeImpact(pullRequests),
    codeContext: [
      {
        repo: SAMPLE_REPO,
        path: "src/grid/export/exportRows.ts",
        source: "pr",
        truncated: false,
        content: [
          "export async function exportRows(grid: Grid, filter?: Filter): Promise<Row[]> {",
          "  const rows: Row[] = [];",
          "  let page: number | undefined = 0;",
          "  do {",
          "    const result = await grid.fetchPage({ filter, page });",
          "    rows.push(...result.rows);",
          "    page = result.nextPage;",
          "  } while (page !== undefined);",
          "  return rows;",
          "}",
        ].join("\n"),
      },
    ],
    warnings: [],
    mocked: true,
  };
}

const UNIT_SCENARIOS: Omit<Scenario, "id">[] = [
  {
    title: "exportRows returns every row across all pages of a filtered result",
    summary: "With a filter matching three pages of rows, the result contains all rows in page order.",
    category: "functional",
  },
  {
    title: "exportRows returns all rows when no filter is applied",
    summary: "Unfiltered export still walks every page — guards the shared pagination loop.",
    category: "regression",
  },
  {
    title: "exportRows returns an empty array when the filter matches nothing",
    summary: "A single empty page ends the loop without extra fetches.",
    category: "edge",
  },
  {
    title: "exportRows propagates an error when fetching a page fails",
    summary: "A rejected fetchPage call rejects exportRows instead of returning partial rows.",
    category: "negative",
  },
  {
    title: "applyFilters keeps combined filters when paging",
    summary: "Multiple filters are passed unchanged to every page request.",
    category: "regression",
  },
];

const E2E_SCENARIOS: Omit<Scenario, "id">[] = [
  {
    title: "Export to Excel with a filter applied includes every matching row",
    summary: "Filter the Invoices grid to more than one page of rows, export, and check the file has all of them.",
    category: "functional",
  },
  {
    title: "Export to Excel with no filter still exports all rows",
    summary: "Unfiltered export shares the changed code path and must be unchanged.",
    category: "regression",
  },
  {
    title: "Export with a filter that matches zero rows",
    summary: "The export succeeds and produces a file with headers only.",
    category: "edge",
  },
  {
    title: "Export with multiple combined filters across several pages",
    summary: "Exercises the page-by-page fetch the fix introduced.",
    category: "edge",
  },
  {
    title: "Summary report totals match the filtered grid",
    summary: "The Summary report shares the filter code that the PR changed.",
    category: "regression",
  },
];

const withIds = (list: Omit<Scenario, "id">[]): Scenario[] => list.map((s, i) => ({ id: `S${i + 1}`, ...s }));

export function mockSummaries(args: {
  analysis: Analysis;
  testType: TestType;
  feedback?: string;
  previous?: Scenario[];
}): SummariesResult {
  const { analysis, testType, feedback, previous } = args;
  const label = testType === "unit" ? "unit" : "end-to-end";

  const scenarios = previous?.length
    ? previous.map((s) => ({ ...s }))
    : withIds(testType === "unit" ? UNIT_SCENARIOS : E2E_SCENARIOS);
  let reply = `Proposed ${scenarios.length} ${label} test scenarios from the ticket and the code changes.`;

  const request = feedback?.trim();
  if (request) {
    scenarios.push({
      id: nextScenarioId(scenarios.map((s) => s.id)),
      title: `Edge case: ${request}`,
      summary: "Added at reviewer request.",
      category: "edge",
    });
    reply = `Added a scenario for "${request}". (Sample mode — connect an AI model for real refinement.)`;
  }

  return {
    testType,
    ticketIntent: `Fix "${analysis.workItem.title}" so that: ${analysis.workItem.acceptanceCriteria}`,
    scenarios,
    reply,
    warnings: [],
  };
}

export function mockTestCase(scenario: Scenario, testType: TestType, docs: SupportDoc[]): TestCase {
  const unit = testType === "unit";
  return {
    scenarioId: scenario.id,
    testType,
    title: scenario.title,
    preconditions: unit
      ? "A Grid test double whose fetchPage returns pages of rows for the given filter."
      : "User is signed in and the Invoices grid contains more rows than fit on one page.",
    steps: unit
      ? [
          {
            action: "Arrange: stub grid.fetchPage to return 3 pages of 50 rows each, the last with nextPage undefined.",
            expected: "The stub is ready and records each call.",
          },
          { action: "Act: call exportRows(grid, filter).", expected: "The promise resolves." },
          {
            action: "Assert: inspect the returned rows and the recorded fetchPage calls.",
            expected: "150 rows in page order; fetchPage was called 3 times with the same filter.",
          },
        ]
      : [
          { action: "Open Accounts Payable > Invoices.", expected: "The grid loads with the first page of rows." },
          {
            action: "Apply the filter described in this scenario.",
            expected: "The grid shows only matching rows and the footer count updates.",
          },
          { action: "Click Export > Export to Excel.", expected: "A file download starts." },
          {
            action: "Open the downloaded file.",
            expected: "The file contains every row matching the filter, not just the first page.",
          },
        ],
    priority: scenario.category === "functional" ? 1 : 2,
    tags: [scenario.category],
    docRefs: docRefs(docs),
  };
}

export function mockRefineTestCases(testCases: TestCase[], feedback: string): TestCasesResult {
  return {
    testCases: testCases.map((tc) => ({
      ...tc,
      steps: [...tc.steps, { action: `Additional check: ${feedback}`, expected: "Behaviour matches the request." }],
    })),
    reply: `Added a step for "${feedback}" to each test case. (Sample mode — connect an AI model for real refinement.)`,
    warnings: [],
  };
}

export function mockUpload(testCases: TestCase[], planId: number, suiteId: number): UploadResult {
  return {
    mocked: true,
    planId,
    suiteId,
    suiteLinked: true,
    items: testCases.map((tc, i) => ({
      scenarioId: tc.scenarioId,
      title: tc.title,
      testCaseId: 900001 + i,
    })),
  };
}
