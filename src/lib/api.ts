import type { z } from "zod";
import { AppError } from "./errors";

/** Maps any thrown error to a `{ error }` JSON response. */
export function errorResponse(err: unknown): Response {
  const status = err instanceof AppError ? err.status : 500;
  const message = err instanceof Error ? err.message : "Unexpected error";
  if (status >= 500) console.error(err);
  return Response.json({ error: message }, { status });
}

/**
 * Shared wrapper for POST route handlers: parses + validates the JSON body,
 * runs the handler, and maps errors to `{ error }` JSON responses.
 */
export async function handle<T>(
  req: Request,
  schema: z.ZodType<T>,
  fn: (body: T) => Promise<unknown>,
): Promise<Response> {
  try {
    let json: unknown;
    try {
      json = await req.json();
    } catch {
      throw new AppError("Request body must be valid JSON", 400);
    }

    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      const details = parsed.error.issues
        .map((i) => `${i.path.join(".") || "body"}: ${i.message}`)
        .join("; ");
      throw new AppError(details, 400);
    }

    return Response.json(await fn(parsed.data));
  } catch (err) {
    return errorResponse(err);
  }
}
