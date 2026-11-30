import { errorResponse } from "@/lib/api";
import { getPublicConfig } from "@/lib/public-config";

/** Preconfigured settings for the UI — connector status and non-secret values only. */
export async function GET() {
  try {
    return Response.json(getPublicConfig());
  } catch (err) {
    return errorResponse(err);
  }
}
