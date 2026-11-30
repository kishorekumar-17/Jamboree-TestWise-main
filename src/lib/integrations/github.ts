import { getConfig } from "../config";
import { ConfigError } from "../errors";
import { fetchJson } from "../http";
import type { ChangedFile, PullRequestDiff, PullRequestRef } from "../domain";

/** Cap per-file patch size so a huge diff can't blow up LLM prompts. */
const MAX_PATCH_CHARS = 4000;
const MAX_PAGES = 3; // 100 files per page → up to 300 changed files

interface GitHubFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patch?: string;
}

export async function getPullRequestDiff(ref: PullRequestRef): Promise<PullRequestDiff> {
  const { GITHUB_TOKEN, GITHUB_API_URL } = getConfig();
  if (!GITHUB_TOKEN) {
    throw new ConfigError("GitHub is not configured. Set GITHUB_TOKEN, or set USE_MOCKS=true.");
  }

  const headers = {
    Authorization: `Bearer ${GITHUB_TOKEN}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const api = `${GITHUB_API_URL.replace(/\/+$/, "")}/repos/${ref.owner}/${ref.repo}/pulls/${ref.number}`;
  const label = `GitHub PR ${ref.owner}/${ref.repo}#${ref.number}`;

  const pr = await fetchJson<{ title: string }>(api, { headers }, `${label} lookup`);

  const files: ChangedFile[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const batch = await fetchJson<GitHubFile[]>(
      `${api}/files?per_page=100&page=${page}`,
      { headers },
      `${label} files`,
    );
    for (const f of batch) {
      files.push({
        path: f.filename,
        status: f.status,
        additions: f.additions,
        deletions: f.deletions,
        patch: f.patch?.slice(0, MAX_PATCH_CHARS),
      });
    }
    if (batch.length < 100) break;
  }

  return { ref, title: pr.title, files };
}
