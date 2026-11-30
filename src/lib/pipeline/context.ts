import type { IngestResult } from "../domain";

const MAX_DIFF_CHARS = 12000;

/** Renders the ingested ticket + PR + impact map as prompt context for the LLM. */
export function describeIngest(ingest: IngestResult): string {
  const { workItem, pullRequests, impact } = ingest;

  let diffBudget = MAX_DIFF_CHARS;
  const diffs = pullRequests
    .flatMap((pr) => pr.files)
    .filter((f) => f.patch)
    .map((f) => {
      const patch = (f.patch ?? "").slice(0, Math.max(diffBudget, 0));
      diffBudget -= patch.length;
      return patch ? `--- ${f.path}\n${patch}` : "";
    })
    .filter(Boolean)
    .join("\n\n");

  return [
    `# Ticket ${workItem.id} (${workItem.type}): ${workItem.title}`,
    `## Description\n${workItem.description || "(none)"}`,
    `## Acceptance criteria\n${workItem.acceptanceCriteria || "(none)"}`,
    `## Developer notes\n${workItem.devNotes.map((n) => `- ${n}`).join("\n") || "(none)"}`,
    `## Pull requests\n${pullRequests.map((pr) => `- ${pr.ref.url}: ${pr.title}`).join("\n") || "(none)"}`,
    `## Impacted modules\n${
      impact.map((m) => `- [${m.risk}] ${m.module} — ${m.reason}`).join("\n") || "(none)"
    }`,
    diffs ? `## Code changes\n${diffs}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
