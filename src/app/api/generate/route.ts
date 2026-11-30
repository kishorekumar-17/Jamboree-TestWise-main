import { z } from "zod";
import { handle } from "@/lib/api";
import { ingestResultSchema, scenarioSchema } from "@/lib/domain";
import { generateTestCases } from "@/lib/pipeline/generate";

const bodySchema = z.object({
  ingest: ingestResultSchema,
  /** Only the scenarios the reviewer approved at Checkpoint 1. */
  scenarios: z.array(scenarioSchema).min(1).max(25),
});

export async function POST(req: Request) {
  return handle(req, bodySchema, async (body) => ({
    testCases: await generateTestCases(body),
  }));
}
