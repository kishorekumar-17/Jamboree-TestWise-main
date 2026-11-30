import { z } from "zod";
import { mapLimit } from "../async";
import {
  testStepSchema,
  type Analysis,
  type Scenario,
  type TestCase,
  type TestCasesResult,
  type TestType,
} from "../domain";
import { ensureUniqueIds } from "../ids";
import { docRefs, searchSupportDocs, type SupportDocResult } from "../integrations/support-docs";
import { getLlm } from "../llm";
import { mockRefineTestCases, mockTestCase } from "../mocks";
import { describeAnalysis, describeDocs } from "./context";

const caseFields = {
  title: z.string().min(1),
  preconditions: z.string(),
  steps: z.array(testStepSchema).min(1),
  priority: z.number().int().min(1).max(4),
  tags: z.array(z.string()),
};
const llmCaseSchema = z.object(caseFields);
const llmRefineSchema = z.object({
  reply: z.string(),
  testCases: z.array(z.object({ scenarioId: z.string(), ...caseFields })),
});

const STYLE: Record<TestType, string> = {
  unit: `UNIT test case for the code under change. Preconditions describe the setup (fixtures,
mocks/stubs, test data). Steps follow Arrange / Act / Assert and name the real functions,
parameters and return values from the source code. Expected results are precise, checkable outcomes.`,
  e2e: `END-TO-END manual test case. Follow the product's real UI click-paths and labels from the
SUPPORT DOCUMENTATION; do not invent screens or buttons that the docs and ticket don't support.
Each step is one user action with an observable expected result.`,
};

const CASE_SHAPE = `{ "title": string, "preconditions": string,
  "steps": [{ "action": string, "expected": string }],
  "priority": 1 | 2 | 3 | 4, "tags": string[] }`;

const generateSystem = (testType: TestType) => `You are a senior QA engineer writing one detailed ${STYLE[testType]}
Priority is 1 (critical) to 4 (low). Tags are short keywords.

JSON shape:
${CASE_SHAPE}`;

const refineSystem = (testType: TestType) => `You are a senior QA engineer revising a set of test cases at a reviewer's request.
Each is a ${STYLE[testType]}
The current test cases may include the reviewer's manual edits — keep them unless the request says otherwise.
Keep every scenarioId stable and return the COMPLETE updated list, unchanged cases included.
New test cases get new scenarioIds.

JSON shape:
{ "reply": string (one sentence describing what you changed),
  "testCases": [{ "scenarioId": string, "title": string, "preconditions": string,
                  "steps": [{ "action": string, "expected": string }],
                  "priority": 1 | 2 | 3 | 4, "tags": string[] }] }`;

const NO_DOCS: SupportDocResult = { docs: [], provider: "local" };

/** Generate Test Case: expand the selected summaries into full test cases with steps. */
export async function generateTestCases(args: {
  analysis: Analysis;
  testType: TestType;
  scenarios: Scenario[];
}): Promise<TestCasesResult> {
  const { analysis, testType, scenarios } = args;
  const llm = getLlm();
  const warnings = new Set<string>();
  const context = llm ? describeAnalysis(analysis, { includeCode: testType === "unit" }) : "";

  const testCases = await mapLimit(scenarios, 4, async (scenario): Promise<TestCase> => {
    const docs =
      testType === "e2e" ? await searchSupportDocs(`${scenario.title} ${analysis.workItem.title}`, 3) : NO_DOCS;
    if (docs.warning) warnings.add(docs.warning);
    if (!llm) return mockTestCase(scenario, testType, docs.docs);

    const generated = await llm.completeJson({
      system: generateSystem(testType),
      prompt: [
        context,
        `## Scenario to write\nTitle: ${scenario.title}\nSummary: ${scenario.summary}\nCategory: ${scenario.category}`,
        testType === "e2e" ? describeDocs(docs.docs) : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      schema: llmCaseSchema,
    });
    return { ...generated, scenarioId: scenario.id, testType, docRefs: docRefs(docs.docs) };
  });

  return { testCases, warnings: [...warnings] };
}

/** AI-chat refinement of the (possibly hand-edited) detailed test cases. */
export async function refineTestCases(args: {
  analysis: Analysis;
  testType: TestType;
  testCases: TestCase[];
  feedback: string;
}): Promise<TestCasesResult> {
  const { analysis, testType, testCases, feedback } = args;
  const llm = getLlm();
  if (!llm) return mockRefineTestCases(testCases, feedback);

  const current = testCases.map((tc) => ({
    scenarioId: tc.scenarioId,
    title: tc.title,
    preconditions: tc.preconditions,
    steps: tc.steps,
    priority: tc.priority,
    tags: tc.tags,
  }));

  const response = await llm.completeJson({
    system: refineSystem(testType),
    prompt: [
      describeAnalysis(analysis, { includeCode: testType === "unit" }),
      `## Current test cases\n${JSON.stringify(current)}`,
      `## Reviewer request\n${feedback}`,
    ].join("\n\n"),
    schema: llmRefineSchema,
  });

  const refsById = new Map(testCases.map((tc) => [tc.scenarioId, tc.docRefs]));
  const ids = ensureUniqueIds(response.testCases.map((tc) => tc.scenarioId));

  return {
    testCases: response.testCases.map((tc, i) => ({
      ...tc,
      scenarioId: ids[i],
      testType,
      docRefs: refsById.get(tc.scenarioId) ?? [],
    })),
    reply: response.reply,
    warnings: [],
  };
}
