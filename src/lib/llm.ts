import type { z } from "zod";
import { getConfig } from "./config";
import { AppError, ConfigError } from "./errors";
import { fetchJson } from "./http";

/**
 * Minimal provider-agnostic LLM interface. Pipeline stages ask for JSON that
 * matches a zod schema; a provider only has to turn (system, prompt) into text.
 */
export interface LlmClient {
  completeJson<T>(args: {
    system: string;
    prompt: string;
    schema: z.ZodType<T>;
  }): Promise<T>;
}

/** Returns null when LLM_PROVIDER=mock — callers fall back to canned output. */
export function getLlm(): LlmClient | null {
  const c = getConfig();
  switch (c.LLM_PROVIDER) {
    case "mock":
      return null;
    case "anthropic": {
      if (!c.ANTHROPIC_API_KEY) {
        throw new ConfigError("LLM_PROVIDER=anthropic requires ANTHROPIC_API_KEY.");
      }
      return anthropicClient(c.ANTHROPIC_API_KEY, c.LLM_MODEL);
    }
  }
}

function anthropicClient(apiKey: string, model: string): LlmClient {
  return {
    async completeJson({ system, prompt, schema }) {
      const res = await fetchJson<{ content: { type: string; text?: string }[] }>(
        "https://api.anthropic.com/v1/messages",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model,
            max_tokens: 8192,
            system: `${system}\n\nRespond with a single JSON object only — no prose, no code fences.`,
            messages: [{ role: "user", content: prompt }],
          }),
        },
        "Anthropic request",
      );

      const text = res.content
        .filter((b) => b.type === "text")
        .map((b) => b.text ?? "")
        .join("");
      return parseJson(text, schema);
    },
  };
}

function parseJson<T>(text: string, schema: z.ZodType<T>): T {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) {
    throw new AppError("LLM response did not contain a JSON object", 502);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new AppError("LLM response was not valid JSON", 502);
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new AppError(`LLM response did not match the expected shape — ${details}`, 502);
  }
  return parsed.data;
}
