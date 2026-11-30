import { getConfig } from "../config";
import type { Analysis, CodeSnippet, PullRequestDiff, WorkItem } from "../domain";
import { analyzeImpact } from "../impact";
import { getWorkItem } from "../integrations/ado";
import { withGithubMcp, type GithubMcp } from "../integrations/github-mcp";
import { errorMessage } from "../json";
import { mockAnalysis } from "../mocks";

const MAX_CONTEXT_FILES = 6;
const MAX_SEARCH_FILES = 3;
const MAX_FILE_CHARS = 6_000;
const SKIP_FILE =
  /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$|\.(lock|png|jpe?g|gif|svg|ico|webp|pdf|zip|map|snap)$|\.min\.js$/i;

const STOP_WORDS = new Set(
  "the a an and or to of in on for with when is are be not should does do from by at as it this that user users bug issue fix add update new able can cannot error page".split(
    " ",
  ),
);

/**
 * Analyze: fetch the ADO work item, read its linked PRs through GitHub MCP,
 * build the impact map, and collect source code for the AI to reason about.
 * GitHub problems are reported as warnings so the ticket analysis still succeeds.
 */
export async function analyze(workItemId: number): Promise<Analysis> {
  const config = getConfig();
  if (config.USE_MOCKS) return mockAnalysis(workItemId);

  const workItem = await getWorkItem(workItemId);
  const warnings: string[] = [];
  let pullRequests: PullRequestDiff[] = [];
  let codeContext: CodeSnippet[] = [];

  if (!config.GITHUB_TOKEN) {
    warnings.push("GitHub is not configured (GITHUB_TOKEN) — code analysis was skipped.");
  } else {
    try {
      await withGithubMcp(async (gh) => {
        pullRequests = await readPullRequests(gh, workItem, warnings);
        codeContext =
          pullRequests.length > 0
            ? await collectFromPullRequests(gh, pullRequests, warnings)
            : await collectFromSearch(gh, config.GITHUB_REPO, workItem, warnings);
      });
    } catch (err) {
      warnings.push(`GitHub code analysis failed: ${errorMessage(err)}`);
    }
  }

  return {
    workItem,
    pullRequests,
    impact: analyzeImpact(pullRequests),
    codeContext,
    warnings,
    mocked: false,
  };
}

async function readPullRequests(gh: GithubMcp, workItem: WorkItem, warnings: string[]) {
  if (workItem.pullRequests.length === 0) {
    warnings.push(
      "No GitHub pull request is linked to this work item — searched the configured repository for related code instead.",
    );
  }
  const diffs: PullRequestDiff[] = [];
  for (const ref of workItem.pullRequests) {
    try {
      diffs.push(await gh.getPullRequestDiff(ref));
    } catch (err) {
      warnings.push(`Could not read ${ref.owner}/${ref.repo}#${ref.number}: ${errorMessage(err)}`);
    }
  }
  return diffs;
}

/** The most-changed source files across the PRs, read at each PR's head. */
export function pickContextFiles(pullRequests: PullRequestDiff[], max = MAX_CONTEXT_FILES) {
  const seen = new Set<string>();
  return pullRequests
    .flatMap((pr) => pr.files.map((file) => ({ pr, file })))
    .filter(({ file }) => file.status !== "removed" && !SKIP_FILE.test(file.path))
    .sort((a, b) => b.file.additions + b.file.deletions - (a.file.additions + a.file.deletions))
    .filter(({ pr, file }) => {
      const key = `${pr.ref.owner}/${pr.ref.repo}:${file.path}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, max)
    .map(({ pr, file }) => ({
      owner: pr.ref.owner,
      repo: pr.ref.repo,
      path: file.path,
      ref: `refs/pull/${pr.ref.number}/head`,
    }));
}

async function collectFromPullRequests(gh: GithubMcp, pullRequests: PullRequestDiff[], warnings: string[]) {
  const snippets: CodeSnippet[] = [];
  for (const f of pickContextFiles(pullRequests)) {
    try {
      const content = await gh.getFileContents(f.owner, f.repo, f.path, f.ref);
      snippets.push(snippet(`${f.owner}/${f.repo}`, f.path, "pr", content));
    } catch (err) {
      warnings.push(`Could not read ${f.path}: ${errorMessage(err)}`);
    }
  }
  return snippets;
}

/** Distinctive words from a ticket title, longest first. */
export function searchKeywords(title: string): string[] {
  const words = title
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  return [...new Set(words)].sort((a, b) => b.length - a.length);
}

async function collectFromSearch(
  gh: GithubMcp,
  repo: string | undefined,
  workItem: WorkItem,
  warnings: string[],
) {
  if (!repo) {
    warnings.push("Set GITHUB_REPO so TestWise can search the codebase when no PR is linked.");
    return [];
  }
  const keywords = searchKeywords(workItem.title);
  if (keywords.length === 0) return [];

  let paths = await gh.searchCode(repo, keywords.slice(0, 3).join(" "), MAX_SEARCH_FILES);
  if (paths.length === 0 && keywords.length > 1) {
    paths = await gh.searchCode(repo, keywords[0], MAX_SEARCH_FILES);
  }
  if (paths.length === 0) {
    warnings.push(`Code search in ${repo} found no files related to the ticket title.`);
    return [];
  }

  const [owner, name] = repo.split("/");
  const snippets: CodeSnippet[] = [];
  for (const path of paths) {
    try {
      snippets.push(snippet(repo, path, "search", await gh.getFileContents(owner, name, path)));
    } catch (err) {
      warnings.push(`Could not read ${path}: ${errorMessage(err)}`);
    }
  }
  return snippets;
}

function snippet(repo: string, path: string, source: CodeSnippet["source"], content: string): CodeSnippet {
  const truncated = content.length > MAX_FILE_CHARS;
  return { repo, path, source, truncated, content: truncated ? content.slice(0, MAX_FILE_CHARS) : content };
}
