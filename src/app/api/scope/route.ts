import { z } from "zod";
import { handle } from "@/lib/api";
import { ingestResultSchema, scenarioSchema } from "@/lib/domain";
import { proposeScope } from "@/lib/pipeline/scope";

const bodySchema = z.object({
  ingest: ingestResultSchema,
  /** Reviewer's chat message, when refining an existing scope. */
  feedback: z.string().max(2000).optional(),
  previous: z.array(scenarioSchema).optional(),
  /** Target suite, used to flag scenarios that already have a test case. */
  planId: z.number().int().positive().optional(),
  suiteId: z.number().int().positive().optional(),
});

export async function POST(req: Request) {
  return handle(req, bodySchema, (body) => proposeScope(body));
}
