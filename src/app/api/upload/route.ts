import { z } from "zod";
import { handle } from "@/lib/api";
import { testCaseSchema } from "@/lib/domain";
import { uploadTestCases } from "@/lib/pipeline/upload";

const bodySchema = z.object({
  testCases: z.array(testCaseSchema).min(1).max(50),
  /** The work item the test cases trace back to ("Tested By" link). */
  workItemId: z.number().int().positive(),
  planId: z.number().int().positive(),
  suiteId: z.number().int().positive(),
});

export async function POST(req: Request) {
  return handle(req, bodySchema, (body) => uploadTestCases(body));
}
