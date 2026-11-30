import type { Analysis } from "../domain";
import type { SupportDoc } from "../integrations/support-docs";

const MAX_DIFF_CHARS = 12_000;
const MAX_CODE_CHARS = 24_000;

/** Takes strings in order until `budget` characters are used. */
function withinBudget(parts: string[], budget: number): string[] {
  const out: string[] = [];
  let left = budget;
  for (const part of parts) {
    if (left <= 0) break;
    const piece = part.slice(0, left);
    out.push(piece);
    left -= piece.length;
  }
  return out;
}

/**
 * Renders the analysed ticket, PR changes, impact map and (optionally) source
 * code as prompt context for the LLM.
 */
export function describeAnalysis(analysis: Analysis, opts: { includeCode: boolean }): string {
  const { workItem, pullRequests, impact, codeContext } = analysis;

  const diffs = withinBudget(
    pullRequests.flatMap((pr) => pr.files.filter((f) => f.patch).map((f) => `--- ${f.path}\n${f.patch}`)),
    MAX_DIFF_CHARS,
  ).join("\n\n");

  const code = opts.includeCode
    ? withinBudget(
        codeContext.map(
          (c) => `### ${c.repo}/${c.path}${c.truncated ? " (truncated)" : ""}\n\`\`\`\n${c.content}\n\`\`\``,
        ),
        MAX_CODE_CHARS,
      ).join("\n\n")
    : "";

  return [
    `# Work item ${workItem.id} (${workItem.type}): ${workItem.title}`,
    `## Description\n${workItem.description || "(none)"}`,
    `## Acceptance criteria\n${workItem.acceptanceCriteria || "(none)"}`,
    `## Developer notes\n${workItem.devNotes.map((n) => `- ${n}`).join("\n") || "(none)"}`,
    `## Pull requests\n${pullRequests.map((pr) => `- ${pr.ref.url}: ${pr.title}`).join("\n") || "(none)"}`,
    `## Impacted modules\n${impact.map((m) => `- [${m.risk}] ${m.module} — ${m.reason}`).join("\n") || "(none)"}`,
    diffs ? `## Code changes (diff)\n${diffs}` : "",
    code ? `## Source code\n${code}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function describeDocs(docs: readonly SupportDoc[]): string {
  const body = docs
    .map((d) => `### ${d.title}${d.source ? ` (${d.source})` : ""}\n${d.content}`)
    .join("\n\n");
  return `## Support documentation\n${body || "(no matching support documentation found)"}`;
}
