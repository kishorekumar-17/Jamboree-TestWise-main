import { z } from "zod";
import { handle } from "@/lib/api";
import { ingest } from "@/lib/pipeline/ingest";

const bodySchema = z.object({
  adoId: z.number().int().positive(),
});

export async function POST(req: Request) {
  return handle(req, bodySchema, ({ adoId }) => ingest(adoId));
}
