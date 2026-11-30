import { testCaseSchema, type IngestResult, type Scenario, type TestCase } from "../domain";
import { searchHelpDocs } from "../helpdocs";
import { getLlm } from "../llm";
import { mockTestCase } from "../mocks";
import { describeIngest } from "./context";

/** What we ask the model for; scenarioId and helpDocRefs are filled in by us. */
const llmTestCaseSchema = testCaseSchema.omit({ scenarioId: true, helpDocRefs: true });

const SYSTEM = `You are a senior QA engineer writing one detailed manual test case.
Use the HELP DOCUMENTATION excerpts to write steps that follow the product's real UI click-paths
and use its real labels. Do not invent screens or buttons that the docs and ticket don't support.
Each step has an "action" the tester performs and an "expected" observable result.
Priority is 1 (critical) to 4 (low).

JSON shape:
{ "title": string, "preconditions": string,
  "steps": [{ "action": string, "expected": string }],
  "priority": 1|2|3|4, "tags": string[] }`;

/** Stage 4: expand approved scenario titles into full, HelpDoc-grounded test cases. */
export async function generateTestCases(args: {
  ingest: IngestResult;
  scenarios: Scenario[];
}): Promise<TestCase[]> {
  const { ingest, scenarios } = args;
  const llm = getLlm();
  const context = llm ? describeIngest(ingest) : "";

  return Promise.all(
    scenarios.map(async (scenario) => {
      const docs = await searchHelpDocs(`${scenario.title} ${ingest.workItem.title}`, 3);
      if (!llm) return mockTestCase(scenario, docs);

      const generated = await llm.completeJson({
        system: SYSTEM,
        prompt: [
          context,
          `## Scenario to write\n${scenario.title}\nCategory: ${scenario.category}\nWhy: ${scenario.rationale}`,
          `## Help documentation\n${
            docs.map((d) => `### ${d.source} › ${d.heading}\n${d.text}`).join("\n\n") ||
            "(no matching help documentation found)"
          }`,
        ].join("\n\n"),
        schema: llmTestCaseSchema,
      });

      return {
        ...generated,
        scenarioId: scenario.id,
        helpDocRefs: docs.map((d) => `${d.source} › ${d.heading}`),
      };
    }),
  );
}
