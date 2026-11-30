import { z } from "zod";
import { handle } from "@/lib/api";
import { testCaseSchema } from "@/lib/domain";
import { publishTestCases } from "@/lib/pipeline/publish";

const bodySchema = z.object({
  testCases: z.array(testCaseSchema).min(1).max(50),
  /** The ticket the test cases trace back to. */
  workItemId: z.number().int().positive(),
  planId: z.number().int().positive(),
  suiteId: z.number().int().positive(),
});

export async function POST(req: Request) {
  return handle(req, bodySchema, (body) => publishTestCases(body));
}
