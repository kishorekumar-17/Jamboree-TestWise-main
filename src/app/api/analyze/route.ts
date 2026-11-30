import { z } from "zod";
import { handle } from "@/lib/api";
import { analyze } from "@/lib/pipeline/analyze";

const bodySchema = z.object({
  /** Azure DevOps work item ID — bug, user story or task. */
  workItemId: z.number().int().positive(),
});

export async function POST(req: Request) {
  return handle(req, bodySchema, ({ workItemId }) => analyze(workItemId));
}
