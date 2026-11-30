import { z } from "zod";
import { ConfigError } from "./errors";

/** Treat empty strings (e.g. `ADO_PAT=` in .env) as "not set". */
const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);

const optionalString = z.preprocess(emptyToUndefined, z.string().optional());

const envSchema = z.object({
  USE_MOCKS: z
    .preprocess(emptyToUndefined, z.enum(["true", "false"]).default("true"))
    .transform((v) => v === "true"),

  ADO_ORG_URL: z.preprocess(emptyToUndefined, z.url().optional()),
  ADO_PROJECT: optionalString,
  ADO_PAT: optionalString,

  GITHUB_API_URL: z.preprocess(
    emptyToUndefined,
    z.url().default("https://api.github.com"),
  ),
  GITHUB_TOKEN: optionalString,

  LLM_PROVIDER: z.preprocess(
    emptyToUndefined,
    z.enum(["mock", "anthropic"]).default("mock"),
  ),
  ANTHROPIC_API_KEY: optionalString,
  LLM_MODEL: z.preprocess(emptyToUndefined, z.string().default("claude-sonnet-5-5")),

  HELPDOCS_DIR: z.preprocess(emptyToUndefined, z.string().default("data/helpdocs")),
});

export type AppConfig = z.infer<typeof envSchema>;

let cached: AppConfig | undefined;

export function getConfig(): AppConfig {
  if (!cached) {
    const parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
      const details = parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
      throw new ConfigError(`Invalid environment configuration — ${details}`);
    }
    cached = parsed.data;
  }
  return cached;
}
