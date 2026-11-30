/** Small helpers for reading loosely-shaped JSON from external services. */

export type JsonObject = Record<string, unknown>;

export const isObject = (v: unknown): v is JsonObject =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export const asString = (v: unknown): string => (typeof v === "string" ? v : "");

export const asNumber = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** First non-empty string value among `keys`. */
export function firstString(obj: JsonObject, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));
