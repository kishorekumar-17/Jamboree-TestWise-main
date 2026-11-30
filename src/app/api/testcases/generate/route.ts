import { z } from "zod";
import { handle } from "@/lib/api";
import { analysisSchema, scenarioSchema, testTypeSchema } from "@/lib/domain";
import { generateTestCases } from "@/lib/pipeline/testcases";

const bodySchema = z.object({
  analysis: analysisSchema,
  testType: testTypeSchema,
  /** The summaries the user selected in the grid. */
  scenarios: z.array(scenarioSchema).min(1).max(25),
});

export async function POST(req: Request) {
  return handle(req, bodySchema, (body) => generateTestCases(body));
}
