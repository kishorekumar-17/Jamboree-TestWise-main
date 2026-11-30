import { z } from "zod";
import { getConfig } from "../config";
import { categorySchema, type Analysis, type Scenario, type SummariesResult, type TestType } from "../domain";
import { ensureUniqueIds } from "../ids";
import { listSuiteTestCaseTitles } from "../integrations/ado";
import { searchSupportDocs } from "../integrations/support-docs";
import { errorMessage } from "../json";
import { getLlm } from "../llm";
import { mockSummaries } from "../mocks";
import { describeAnalysis, describeDocs } from "./context";

const llmSchema = z.object({
  ticketIntent: z.string(),
  reply: z.string(),
  scenarios: z.array(
    z.object({ id: z.string(), title: z.string(), summary: z.string(), category: categorySchema }),
  ),
});

const FOCUS: Record<TestType, string> = {
  unit: `UNIT test scenarios: verify the individual functions and modules touched by the change —
inputs and outputs, branches, boundary values, error handling, and regressions in callers visible
in the source code. Name the function or module under test in each title.`,
  e2e: `END-TO-END test scenarios: verify complete user journeys through the product UI that exercise
the change — the acceptance criteria, regressions in impacted features, boundary conditions and
failure paths. Use the product's feature names from the support documentation.`,
};

const system = (testType: TestType) => `You are a senior QA engineer planning test coverage for a software change.
Propose ${FOCUS[testType]}
Output SUMMARIES ONLY — a title and a one-or-two-sentence summary per scenario, no test steps.
Be specific to this change; avoid generic scenarios. Usually 4–8 scenarios.
When a current scope is given it may contain the reviewer's manual edits: keep those edits and the
existing ids unless the reviewer's request says otherwise, and give new scenarios new ids.

JSON shape:
{ "ticketIntent": string (one or two sentences: what the change is meant to achieve),
  "reply": string (one sentence to the reviewer describing what you proposed or changed),
  "scenarios": [{ "id": "S1", "title": string, "summary": string,
                  "category": "functional" | "regression" | "edge" | "negative" }] }`;

/**
 * Test case summaries for the editable grid. With `previous` + `feedback`
 * this is the AI-chat refinement of that grid.
 */
export async function proposeSummaries(args: {
  analysis: Analysis;
  testType: TestType;
  feedback?: string;
  previous?: Scenario[];
  planId?: number;
  suiteId?: number;
}): Promise<SummariesResult> {
  const { analysis, testType, feedback, previous } = args;
  const warnings: string[] = [];
  const llm = getLlm();

  let result: SummariesResult;
  if (!llm) {
    result = mockSummaries({ analysis, testType, feedback, previous });
  } else {
    const docs = testType === "e2e" ? await searchSupportDocs(analysis.workItem.title, 3) : undefined;
    if (docs?.warning) warnings.push(docs.warning);

    const current = previous?.map(({ id, title, summary, category }) => ({ id, title, summary, category }));
    const response = await llm.completeJson({
      system: system(testType),
      prompt: [
        describeAnalysis(analysis, { includeCode: testType === "unit" }),
        docs ? describeDocs(docs.docs) : "",
        current?.length ? `## Current scope\n${JSON.stringify(current)}` : "",
        feedback ? `## Reviewer request\n${feedback}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      schema: llmSchema,
    });

    const ids = ensureUniqueIds(response.scenarios.map((s) => s.id));
    result = {
      testType,
      ticketIntent: response.ticketIntent,
      reply: response.reply,
      scenarios: response.scenarios.map((s, i) => ({ ...s, id: ids[i] })),
      warnings: [],
    };
  }

  const config = getConfig();
  const scenarios = await flagDuplicates(
    result.scenarios,
    args.planId ?? config.ADO_TEST_PLAN_ID,
    args.suiteId ?? config.ADO_TEST_SUITE_ID,
    warnings,
  );
  return { ...result, scenarios, warnings: [...result.warnings, ...warnings] };
}

/** Marks scenarios whose title closely matches a test case already in the target suite. */
async function flagDuplicates(
  scenarios: Scenario[],
  planId: number | undefined,
  suiteId: number | undefined,
  warnings: string[],
): Promise<Scenario[]> {
  if (getConfig().USE_MOCKS || !planId || !suiteId) return scenarios;

  let existing: string[];
  try {
    existing = (await listSuiteTestCaseTitles(planId, suiteId)).map(normalize);
  } catch (err) {
    warnings.push(`Duplicate check against suite ${suiteId} was skipped: ${errorMessage(err)}`);
    return scenarios;
  }

  return scenarios.map((s) => {
    const title = normalize(s.title);
    const possibleDuplicate =
      title.length > 0 && existing.some((e) => e === title || e.includes(title) || title.includes(e));
    return { ...s, possibleDuplicate };
  });
}

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
