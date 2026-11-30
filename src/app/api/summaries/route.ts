import { z } from "zod";
import { handle } from "@/lib/api";
import { analysisSchema, scenarioSchema, testTypeSchema } from "@/lib/domain";
import { proposeSummaries } from "@/lib/pipeline/summaries";

const bodySchema = z.object({
  analysis: analysisSchema,
  testType: testTypeSchema,
  /** AI chat message, when refining the current grid. */
  feedback: z.string().max(4000).optional(),
  /** The grid as currently shown, including manual edits. */
  previous: z.array(scenarioSchema).max(50).optional(),
  /** Suite to check for duplicates; defaults to ADO_TEST_PLAN_ID / ADO_TEST_SUITE_ID. */
  planId: z.number().int().positive().optional(),
  suiteId: z.number().int().positive().optional(),
});

export async function POST(req: Request) {
  return handle(req, bodySchema, (body) => proposeSummaries(body));
}
