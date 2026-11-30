import { z } from "zod";
import { ConfigError } from "./errors";

/** Treat empty strings (e.g. `ADO_PAT=` in .env) as "not set". */
const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const optionalString = z.preprocess(emptyToUndefined, z.string().optional());
const optionalUrl = z.preprocess(emptyToUndefined, z.url().optional());
const optionalId = z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional());

/**
 * Preconfigured settings, read from the environment (.env.local).
 * Secrets stay on the server — the browser only ever sees `getPublicConfig()`.
 */
const envSchema = z.object({
  /** true = sample ADO/GitHub data, local docs and a fake upload. */
  USE_MOCKS: z
    .preprocess(emptyToUndefined, z.enum(["true", "false"]).default("true"))
    .transform((v) => v === "true"),

  // Azure DevOps — work items + Test Plans
  ADO_ORG_URL: optionalUrl,
  ADO_PROJECT: optionalString,
  ADO_PAT: optionalString,
  ADO_TEST_PLAN_ID: optionalId,
  ADO_TEST_SUITE_ID: optionalId,

  // GitHub — code analysis through the GitHub MCP server
  GITHUB_TOKEN: optionalString,
  GITHUB_REPO: z.preprocess(
    emptyToUndefined,
    z.string().regex(/^[\w.-]+\/[\w.-]+$/, "must look like owner/repo").optional(),
  ),
  GITHUB_MCP_URL: z.preprocess(
    emptyToUndefined,
    z.url().default("https://api.githubcopilot.com/mcp/"),
  ),

  // Support documents — Trimble Agent Studio "Vista Helper" (local markdown fallback)
  SUPPORT_DOCS_URL: optionalUrl,
  SUPPORT_DOCS_TOKEN: optionalString,
  SUPPORT_DOCS_AUTH_HEADER: z.preprocess(emptyToUndefined, z.string().default("Authorization")),
  HELPDOCS_DIR: z.preprocess(emptyToUndefined, z.string().default("data/helpdocs")),

  // LLM
  LLM_PROVIDER: z.preprocess(emptyToUndefined, z.enum(["mock", "anthropic"]).default("mock")),
  ANTHROPIC_API_KEY: optionalString,
  LLM_MODEL: z.preprocess(emptyToUndefined, z.string().default("claude-sonnet-5-5")),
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

type WithRequired<K extends keyof AppConfig> = AppConfig & {
  [P in K]-?: NonNullable<AppConfig[P]>;
};

/** Returns the config, or throws a ConfigError naming every missing variable. */
export function requireConfig<K extends keyof AppConfig>(
  connector: string,
  keys: readonly K[],
): WithRequired<K> {
  const config = getConfig();
  const missing = keys.filter((k) => config[k] === undefined);
  if (missing.length > 0) {
    throw new ConfigError(
      `${connector} is not configured — set ${missing.join(", ")} in .env.local (or USE_MOCKS=true for sample data).`,
    );
  }
  return config as WithRequired<K>;
}
