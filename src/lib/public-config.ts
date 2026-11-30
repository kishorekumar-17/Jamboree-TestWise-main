import { getConfig } from "./config";

/**
 * The browser-safe view of the preconfigured settings: which connectors are
 * live, and the non-secret values (project, repo, default plan/suite).
 * Tokens are reported only as configured / not configured — never sent.
 */

export type ConnectorState = "live" | "sample" | "fallback" | "missing";

export interface ConnectorStatus {
  id: "ado" | "github" | "supportDocs" | "llm";
  label: string;
  state: ConnectorState;
  detail: string;
  /** Env vars that must be set for this connector to go live. */
  missing: string[];
}

export interface PublicConfig {
  mocked: boolean;
  adoOrgUrl?: string;
  project?: string;
  adoPatConfigured: boolean;
  githubTokenConfigured: boolean;
  repository?: string;
  testPlanId?: number;
  testSuiteId?: number;
  supportDocs: string;
  connectors: ConnectorStatus[];
}

const host = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

const unset = (vars: Record<string, unknown>) =>
  Object.entries(vars)
    .filter(([, v]) => v === undefined)
    .map(([k]) => k);

export function getPublicConfig(): PublicConfig {
  const c = getConfig();

  const adoMissing = unset({ ADO_ORG_URL: c.ADO_ORG_URL, ADO_PROJECT: c.ADO_PROJECT, ADO_PAT: c.ADO_PAT });
  const githubMissing = unset({ GITHUB_TOKEN: c.GITHUB_TOKEN, GITHUB_REPO: c.GITHUB_REPO });
  const llmMissing =
    c.LLM_PROVIDER === "anthropic" ? unset({ ANTHROPIC_API_KEY: c.ANTHROPIC_API_KEY }) : [];

  const state = (missing: string[]): ConnectorState =>
    c.USE_MOCKS ? "sample" : missing.length > 0 ? "missing" : "live";

  const supportDocs = c.USE_MOCKS
    ? "Local sample docs (USE_MOCKS=true)"
    : c.SUPPORT_DOCS_URL
      ? `Vista Helper · ${host(c.SUPPORT_DOCS_URL)}`
      : `Local markdown (${c.HELPDOCS_DIR})`;

  return {
    mocked: c.USE_MOCKS,
    adoOrgUrl: c.ADO_ORG_URL,
    project: c.ADO_PROJECT,
    adoPatConfigured: Boolean(c.ADO_PAT),
    githubTokenConfigured: Boolean(c.GITHUB_TOKEN),
    repository: c.GITHUB_REPO,
    testPlanId: c.ADO_TEST_PLAN_ID,
    testSuiteId: c.ADO_TEST_SUITE_ID,
    supportDocs,
    connectors: [
      {
        id: "ado",
        label: "Azure DevOps",
        state: state(adoMissing),
        missing: adoMissing,
        detail: c.USE_MOCKS
          ? "Sample work item + fake upload"
          : `${c.ADO_ORG_URL ?? "(no org)"} / ${c.ADO_PROJECT ?? "(no project)"}`,
      },
      {
        id: "github",
        label: "GitHub (MCP)",
        state: state(githubMissing),
        missing: githubMissing,
        detail: c.USE_MOCKS
          ? "Sample pull request + code"
          : `${c.GITHUB_REPO ?? "(no repository)"} via ${host(c.GITHUB_MCP_URL)}`,
      },
      {
        id: "supportDocs",
        label: "Support docs",
        state: c.USE_MOCKS ? "sample" : c.SUPPORT_DOCS_URL ? "live" : "fallback",
        missing: c.SUPPORT_DOCS_URL ? [] : ["SUPPORT_DOCS_URL"],
        detail: supportDocs,
      },
      {
        id: "llm",
        label: "AI model",
        state: c.LLM_PROVIDER === "mock" ? "sample" : llmMissing.length > 0 ? "missing" : "live",
        missing: llmMissing,
        detail:
          c.LLM_PROVIDER === "mock" ? "Canned responses (LLM_PROVIDER=mock)" : `Anthropic · ${c.LLM_MODEL}`,
      },
    ],
  };
}
