import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  GithubMcp,
  extractToolText,
  parseChangedFiles,
  parseSearchPaths,
  parseUnifiedDiff,
} from "../src/lib/integrations/github-mcp";

const FILES = [
  { filename: "src/grid/export/exportRows.ts", status: "modified", additions: 42, deletions: 18, patch: "@@ -1 +1 @@" },
  { filename: "src/grid/filters/applyFilters.ts", status: "added", additions: 9, deletions: 0 },
];

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

/** A fake GitHub MCP server, so the client is tested over the real MCP protocol. */
async function connectTo(register: (server: McpServer) => void) {
  const server = new McpServer({ name: "fake-github", version: "1.0.0" });
  register(server);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1.0.0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  cleanups.push(() => client.close());
  return GithubMcp.connect(client);
}

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((fn) => fn()));
});

const ref = { owner: "acme", repo: "app", number: 7, url: "https://github.com/acme/app/pull/7" };

describe("GithubMcp against a modern server (pull_request_read)", () => {
  const register = (server: McpServer) => {
    server.registerTool(
      "pull_request_read",
      {
        inputSchema: {
          method: z.string(),
          owner: z.string(),
          repo: z.string(),
          pullNumber: z.number(),
          perPage: z.number().optional(),
        },
      },
      async ({ method, pullNumber }) =>
        method === "get"
          ? text(JSON.stringify({ number: pullNumber, title: "Fix export pagination" }))
          : text(JSON.stringify(FILES)),
    );
    server.registerTool(
      "get_file_contents",
      { inputSchema: { owner: z.string(), repo: z.string(), path: z.string(), ref: z.string().optional() } },
      async ({ path, ref: gitRef }) => ({
        content: [
          { type: "text" as const, text: "successfully downloaded text file" },
          {
            type: "resource" as const,
            resource: { uri: `repo://acme/app/${path}`, mimeType: "text/plain", text: `// ${path} @ ${gitRef ?? "default"}` },
          },
        ],
      }),
    );
    server.registerTool(
      "search_code",
      { inputSchema: { query: z.string(), perPage: z.number().optional() } },
      async ({ query }) =>
        text(JSON.stringify({ total_count: 2, items: [{ path: "src/a.ts" }, { path: "src/b.ts" }], query })),
    );
  };

  it("reads a pull request's title and changed files", async () => {
    const gh = await connectTo(register);
    const diff = await gh.getPullRequestDiff(ref);
    expect(diff.title).toBe("Fix export pagination");
    expect(diff.files.map((f) => f.path)).toEqual(FILES.map((f) => f.filename));
    expect(diff.files[0]).toMatchObject({ additions: 42, deletions: 18, patch: "@@ -1 +1 @@" });
  });

  it("returns file contents from the embedded resource, at the requested ref", async () => {
    const gh = await connectTo(register);
    const content = await gh.getFileContents("acme", "app", "src/x.ts", "refs/pull/7/head");
    expect(content).toBe("// src/x.ts @ refs/pull/7/head");
  });

  it("searches code within a repository", async () => {
    const gh = await connectTo(register);
    expect(await gh.searchCode("acme/app", "export rows")).toEqual(["src/a.ts", "src/b.ts"]);
  });
});

describe("GithubMcp against a legacy server (get_pull_request_*)", () => {
  it("falls back to the older tool names", async () => {
    const gh = await connectTo((server) => {
      const prArgs = { owner: z.string(), repo: z.string(), pullNumber: z.number() };
      server.registerTool("get_pull_request", { inputSchema: prArgs }, async () =>
        text(JSON.stringify({ title: "Legacy PR" })),
      );
      server.registerTool("get_pull_request_files", { inputSchema: prArgs }, async () =>
        text(JSON.stringify(FILES)),
      );
    });
    const diff = await gh.getPullRequestDiff(ref);
    expect(diff.title).toBe("Legacy PR");
    expect(diff.files).toHaveLength(2);
  });

  it("reports tool errors clearly", async () => {
    const gh = await connectTo((server) => {
      server.registerTool(
        "search_code",
        { inputSchema: { query: z.string(), perPage: z.number().optional() } },
        async () => ({ ...text("Bad credentials"), isError: true }),
      );
    });
    await expect(gh.searchCode("acme/app", "x")).rejects.toThrow(/search_code" failed: Bad credentials/);
    await expect(gh.getFileContents("acme", "app", "a.ts")).rejects.toThrow(/does not offer the "get_file_contents"/);
  });
});

describe("response parsing", () => {
  it("parses a unified diff", () => {
    const diff = [
      "diff --git a/src/new.ts b/src/new.ts",
      "new file mode 100644",
      "--- /dev/null",
      "+++ b/src/new.ts",
      "@@ -0,0 +1,2 @@",
      "+line one",
      "+line two",
      "diff --git a/src/old.ts b/src/old.ts",
      "--- a/src/old.ts",
      "+++ b/src/old.ts",
      "@@ -1,2 +1,1 @@",
      "-gone",
      " kept",
    ].join("\n");
    const files = parseUnifiedDiff(diff);
    expect(files).toEqual([
      expect.objectContaining({ path: "src/new.ts", status: "added", additions: 2, deletions: 0 }),
      expect.objectContaining({ path: "src/old.ts", status: "modified", additions: 0, deletions: 1 }),
    ]);
    expect(files[0].patch).toContain("+line one");
  });

  it("returns undefined for text that is not a file list", () => {
    expect(parseChangedFiles("diff --git a/x b/x")).toBeUndefined();
    expect(parseChangedFiles(JSON.stringify({ files: FILES }))).toHaveLength(2);
  });

  it("dedupes search paths and prefers resource text", () => {
    expect(parseSearchPaths(JSON.stringify({ items: [{ path: "a" }, { path: "a" }, { name: "x" }] }))).toEqual(["a"]);
    expect(
      extractToolText({ content: [{ type: "text", text: "note" }, { type: "resource", resource: { text: "body" } }] }),
    ).toEqual({ text: "body", isError: false });
  });
});
