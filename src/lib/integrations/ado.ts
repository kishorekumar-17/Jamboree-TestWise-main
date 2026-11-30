import { getConfig } from "../config";
import { ConfigError } from "../errors";
import { fetchJson } from "../http";
import type { PullRequestRef, TestCase, TestStep, WorkItem } from "../domain";

/**
 * Azure DevOps REST client (work items, comments, Test Plans).
 * NOTE: written against the public REST docs (api-version 7.1) and not yet
 * exercised against a live organisation — verify field names on first real run.
 */

interface AdoContext {
  base: string; // https://dev.azure.com/org
  project: string; // url-encoded
  headers: Record<string, string>;
}

function ctx(): AdoContext {
  const c = getConfig();
  if (!c.ADO_ORG_URL || !c.ADO_PROJECT || !c.ADO_PAT) {
    throw new ConfigError(
      "Azure DevOps is not configured. Set ADO_ORG_URL, ADO_PROJECT and ADO_PAT, or set USE_MOCKS=true.",
    );
  }
  return {
    base: c.ADO_ORG_URL.replace(/\/+$/, ""),
    project: encodeURIComponent(c.ADO_PROJECT),
    headers: {
      Authorization: `Basic ${Buffer.from(`:${c.ADO_PAT}`).toString("base64")}`,
    },
  };
}

export function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const GITHUB_PR_RE = /github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/gi;

export function extractPullRequestRefs(text: string): PullRequestRef[] {
  const found = new Map<string, PullRequestRef>();
  for (const m of text.matchAll(GITHUB_PR_RE)) {
    const [, owner, repo, num] = m;
    const number = Number(num);
    found.set(`${owner}/${repo}#${number}`, {
      owner,
      repo,
      number,
      url: `https://github.com/${owner}/${repo}/pull/${number}`,
    });
  }
  return [...found.values()];
}

interface AdoWorkItemResponse {
  id: number;
  fields: Record<string, unknown>;
  relations?: { rel: string; url: string; attributes?: { name?: string } }[];
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

export async function getWorkItem(id: number): Promise<WorkItem> {
  const { base, project, headers } = ctx();

  const wi = await fetchJson<AdoWorkItemResponse>(
    `${base}/${project}/_apis/wit/workitems/${id}?$expand=relations&api-version=7.1`,
    { headers },
    `ADO work item ${id} lookup`,
  );

  // Comments are best-effort: a PAT without the right scope shouldn't block the flow.
  let devNotes: string[] = [];
  try {
    const comments = await fetchJson<{ comments: { text: string }[] }>(
      `${base}/${project}/_apis/wit/workItems/${id}/comments?api-version=7.1-preview.4`,
      { headers },
      `ADO comments for ${id}`,
    );
    devNotes = comments.comments.map((c) => stripHtml(c.text)).filter(Boolean);
  } catch (err) {
    console.warn(`Could not load comments for work item ${id}:`, err);
  }

  const description = stripHtml(
    str(wi.fields["System.Description"]) || str(wi.fields["Microsoft.VSTS.TCM.ReproSteps"]),
  );
  const acceptanceCriteria = stripHtml(str(wi.fields["Microsoft.VSTS.Common.AcceptanceCriteria"]));

  // PR links: ArtifactLink relations first, then any PR URL mentioned in text.
  const searchable = [
    ...(wi.relations ?? []).map((r) => r.url),
    description,
    ...devNotes,
  ].join("\n");

  return {
    id: wi.id,
    type: str(wi.fields["System.WorkItemType"]) || "Work Item",
    title: str(wi.fields["System.Title"]),
    description,
    acceptanceCriteria,
    devNotes,
    url: `${base}/${project}/_workitems/edit/${wi.id}`,
    pullRequests: extractPullRequestRefs(searchable),
  };
}

/** Titles of test cases already in a suite — used for duplicate detection / style cloning. */
export async function listSuiteTestCaseTitles(planId: number, suiteId: number): Promise<string[]> {
  const { base, project, headers } = ctx();
  const res = await fetchJson<{ value: { workItem: { name: string } }[] }>(
    `${base}/${project}/_apis/testplan/Plans/${planId}/Suites/${suiteId}/TestCase?api-version=7.1`,
    { headers },
    "ADO suite test case listing",
  );
  return res.value.map((v) => v.workItem.name).filter(Boolean);
}

// ---- Publishing --------------------------------------------------------------

const xmlEscape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Builds the `Microsoft.VSTS.TCM.Steps` XML ADO expects (step ids start at 2). */
export function buildStepsXml(steps: TestStep[]): string {
  const html = (text: string) => xmlEscape(`<DIV><P>${xmlEscape(text)}</P></DIV>`);
  const body = steps
    .map(
      (s, i) =>
        `<step id="${i + 2}" type="ValidateStep">` +
        `<parameterizedString isformatted="true">${html(s.action)}</parameterizedString>` +
        `<parameterizedString isformatted="true">${html(s.expected)}</parameterizedString>` +
        `<description/></step>`,
    )
    .join("");
  return `<steps id="0" last="${steps.length + 1}">${body}</steps>`;
}

/** Creates a Test Case work item, linked back to the source ticket ("Tests" relation). */
export async function createTestCase(
  tc: TestCase,
  sourceWorkItemId: number,
): Promise<{ id: number; url: string }> {
  const { base, project, headers } = ctx();

  const ops = [
    { op: "add", path: "/fields/System.Title", value: tc.title },
    { op: "add", path: "/fields/System.Description", value: xmlEscape(tc.preconditions) },
    { op: "add", path: "/fields/Microsoft.VSTS.TCM.Steps", value: buildStepsXml(tc.steps) },
    { op: "add", path: "/fields/Microsoft.VSTS.Common.Priority", value: tc.priority },
    { op: "add", path: "/fields/System.Tags", value: tc.tags.join("; ") },
    {
      op: "add",
      path: "/relations/-",
      value: {
        rel: "Microsoft.VSTS.Common.TestedBy-Reverse",
        url: `${base}/_apis/wit/workItems/${sourceWorkItemId}`,
      },
    },
  ];

  const created = await fetchJson<{ id: number }>(
    `${base}/${project}/_apis/wit/workitems/$Test%20Case?api-version=7.1`,
    {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json-patch+json" },
      body: JSON.stringify(ops),
    },
    `ADO create test case "${tc.title}"`,
  );

  return { id: created.id, url: `${base}/${project}/_workitems/edit/${created.id}` };
}

export async function addTestCasesToSuite(
  planId: number,
  suiteId: number,
  testCaseIds: number[],
): Promise<void> {
  const { base, project, headers } = ctx();
  await fetchJson<unknown>(
    `${base}/${project}/_apis/testplan/Plans/${planId}/Suites/${suiteId}/TestCase?api-version=7.1`,
    {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(testCaseIds.map((id) => ({ workItem: { id } }))),
    },
    "ADO add test cases to suite",
  );
}
