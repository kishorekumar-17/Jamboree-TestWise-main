import { z } from "zod";
import { handle } from "@/lib/api";
import { analysisSchema, testCaseSchema, testTypeSchema } from "@/lib/domain";
import { refineTestCases } from "@/lib/pipeline/testcases";

const bodySchema = z.object({
  analysis: analysisSchema,
  testType: testTypeSchema,
  /** The test cases as currently shown, including manual edits. */
  testCases: z.array(testCaseSchema).min(1).max(50),
  feedback: z.string().trim().min(1).max(4000),
});

export async function POST(req: Request) {
  return handle(req, bodySchema, (body) => refineTestCases(body));
}
