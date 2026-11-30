import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { requireConfig } from "../config";
import type { ChangedFile, PullRequestDiff, PullRequestRef } from "../domain";
import { AppError } from "../errors";
import { asNumber, asString, errorMessage, isObject, tryParseJson } from "../json";

/**
 * GitHub access through the GitHub MCP server (https://github.com/github/github-mcp-server).
 *
 * Tool names differ between server versions — newer servers group PR operations
 * under `pull_request_read` (with a `method` argument), older ones expose
 * `get_pull_request`, `get_pull_request_files` and `get_pull_request_diff`.
 * We list the server's tools once and pick whichever variant it offers.
 */

/** Cap per-file patch size so a huge diff can't blow up LLM prompts. */
const MAX_PATCH_CHARS = 4000;

/** The subset of the MCP client we use — lets tests plug in an in-memory server. */
export interface McpToolClient {
  listTools(params?: { cursor?: string }): Promise<{ tools: { name: string }[]; nextCursor?: string }>;
  callTool(params: { name: string; arguments?: Record<string, unknown> }): Promise<unknown>;
}

export class GithubMcp {
  private constructor(
    private readonly client: McpToolClient,
    private readonly tools: ReadonlySet<string>,
  ) {}

  static async connect(client: McpToolClient): Promise<GithubMcp> {
    const names = new Set<string>();
    let cursor: string | undefined;
    do {
      const page = await client.listTools(cursor ? { cursor } : undefined);
      for (const tool of page.tools) names.add(tool.name);
      cursor = page.nextCursor;
    } while (cursor);
    return new GithubMcp(client, names);
  }

  has(tool: string): boolean {
    return this.tools.has(tool);
  }

  /** Calls a tool and returns its text output (embedded resource text preferred). */
  async callText(tool: string, args: Record<string, unknown>): Promise<string> {
    if (!this.tools.has(tool)) {
      throw new AppError(`The GitHub MCP server does not offer the "${tool}" tool`, 502);
    }
    const { text, isError } = extractToolText(await this.client.callTool({ name: tool, arguments: args }));
    if (isError) throw new AppError(`GitHub MCP "${tool}" failed: ${text.slice(0, 300)}`, 502);
    return text;
  }

  async getPullRequestTitle(ref: PullRequestRef): Promise<string> {
    const args = { owner: ref.owner, repo: ref.repo, pullNumber: ref.number };
    const raw = this.has("pull_request_read")
      ? await this.callText("pull_request_read", { method: "get", ...args })
      : await this.callText("get_pull_request", args);
    const pr = tryParseJson(raw);
    return (isObject(pr) && asString(pr.title)) || `PR #${ref.number}`;
  }

  async getPullRequestFiles(ref: PullRequestRef): Promise<ChangedFile[]> {
    const args = { owner: ref.owner, repo: ref.repo, pullNumber: ref.number };
    const modern = this.has("pull_request_read");

    const raw = modern
      ? await this.callText("pull_request_read", { method: "get_files", ...args, perPage: 100 })
      : await this.callText("get_pull_request_files", args);
    const files = parseChangedFiles(raw);
    if (files) return files;

    // Some server versions return a unified diff rather than a file list.
    if (modern) return parseUnifiedDiff(await this.callText("pull_request_read", { method: "get_diff", ...args }));
    if (this.has("get_pull_request_diff")) {
      return parseUnifiedDiff(await this.callText("get_pull_request_diff", args));
    }
    throw new AppError(`Could not read the changed files of ${ref.owner}/${ref.repo}#${ref.number}`, 502);
  }

  async getPullRequestDiff(ref: PullRequestRef): Promise<PullRequestDiff> {
    const [title, files] = await Promise.all([this.getPullRequestTitle(ref), this.getPullRequestFiles(ref)]);
    return { ref, title, files };
  }

  /** File contents at `ref` (branch, tag, sha or e.g. `refs/pull/12/head`); default branch if omitted. */
  async getFileContents(owner: string, repo: string, path: string, ref?: string): Promise<string> {
    const text = await this.callText("get_file_contents", { owner, repo, path, ...(ref ? { ref } : {}) });
    if (Array.isArray(tryParseJson(text))) {
      throw new AppError(`${owner}/${repo}/${path} is a directory, not a file`, 502);
    }
    return text;
  }

  /** Paths of files in `repoFullName` (owner/name) matching a code search. */
  async searchCode(repoFullName: string, query: string, limit = 5): Promise<string[]> {
    const raw = await this.callText("search_code", { query: `${query} repo:${repoFullName}`, perPage: limit });
    return parseSearchPaths(raw).slice(0, limit);
  }
}

/** Opens a session with the configured GitHub MCP server, runs `fn`, then closes it. */
export async function withGithubMcp<T>(fn: (gh: GithubMcp) => Promise<T>): Promise<T> {
  const config = requireConfig("GitHub", ["GITHUB_TOKEN"]);

  const transport = new StreamableHTTPClientTransport(new URL(config.GITHUB_MCP_URL), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${config.GITHUB_TOKEN}`,
        // Honoured by GitHub's hosted server: only expose read-only repo + PR tools.
        "X-MCP-Readonly": "true",
        "X-MCP-Toolsets": "repos,pull_requests",
      },
    },
  });
  const client = new Client({ name: "testwise-ai", version: "0.1.0" });

  try {
    await client.connect(transport);
  } catch (err) {
    throw new AppError(
      `Could not connect to the GitHub MCP server at ${config.GITHUB_MCP_URL}: ${errorMessage(err)}`,
      502,
    );
  }

  try {
    return await fn(await GithubMcp.connect(client));
  } finally {
    await client.close().catch(() => undefined);
  }
}

// ---- Response parsing (pure, unit-tested) -------------------------------------

export function extractToolText(result: unknown): { text: string; isError: boolean } {
  const r = isObject(result) ? result : {};
  const content = Array.isArray(r.content) ? r.content.filter(isObject) : [];
  const resources = content
    .filter((c) => c.type === "resource" && isObject(c.resource))
    .map((c) => asString((c.resource as Record<string, unknown>).text))
    .filter(Boolean);
  const texts = content.filter((c) => c.type === "text").map((c) => asString(c.text));
  return { text: (resources.length > 0 ? resources : texts).join("\n"), isError: r.isError === true };
}

/** A JSON list of PR files → ChangedFile[]; undefined when the text isn't such a list. */
export function parseChangedFiles(raw: string): ChangedFile[] | undefined {
  const parsed = tryParseJson(raw);
  const list = Array.isArray(parsed)
    ? parsed
    : isObject(parsed) && Array.isArray(parsed.files)
      ? parsed.files
      : undefined;
  if (!list) return undefined;

  return list.flatMap((f): ChangedFile[] => {
    if (!isObject(f)) return [];
    const path = asString(f.filename) || asString(f.path);
    if (!path) return [];
    const patch = asString(f.patch);
    return [
      {
        path,
        status: asString(f.status) || "modified",
        additions: asNumber(f.additions),
        deletions: asNumber(f.deletions),
        patch: patch ? patch.slice(0, MAX_PATCH_CHARS) : undefined,
      },
    ];
  });
}

/** A unified diff (`diff --git a/x b/x` sections) → ChangedFile[]. */
export function parseUnifiedDiff(diff: string): ChangedFile[] {
  return diff
    .split(/^(?=diff --git )/m)
    .filter((section) => section.startsWith("diff --git "))
    .flatMap((section): ChangedFile[] => {
      const header = /^diff --git a\/(.+?) b\/(.+)$/m.exec(section);
      if (!header) return [];

      let additions = 0;
      let deletions = 0;
      for (const line of section.split(/\r?\n/)) {
        if (line.startsWith("+") && !line.startsWith("+++")) additions++;
        else if (line.startsWith("-") && !line.startsWith("---")) deletions++;
      }

      const status = /^new file mode/m.test(section)
        ? "added"
        : /^deleted file mode/m.test(section)
          ? "removed"
          : /^rename from/m.test(section)
            ? "renamed"
            : "modified";
      const hunk = section.indexOf("\n@@");

      return [
        {
          path: header[2].trim(),
          status,
          additions,
          deletions,
          patch: hunk >= 0 ? section.slice(hunk + 1, hunk + 1 + MAX_PATCH_CHARS) : undefined,
        },
      ];
    });
}

/** search_code output → unique file paths. */
export function parseSearchPaths(raw: string): string[] {
  const parsed = tryParseJson(raw);
  const items = Array.isArray(parsed)
    ? parsed
    : isObject(parsed) && Array.isArray(parsed.items)
      ? parsed.items
      : [];
  const paths = items.flatMap((i) => (isObject(i) && asString(i.path) ? [asString(i.path)] : []));
  return [...new Set(paths)];
}
