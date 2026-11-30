import type { ImpactedModule, PullRequestDiff, Risk } from "./domain";

/**
 * Impact map: groups changed files into modules and scores their risk.
 *
 * v1 is a path-based heuristic (first two directory levels = module).
 * The proposal calls for AST dependency graphs to find the regression "blast
 * zone" (callers of changed symbols) — that is the planned upgrade; keep the
 * `analyzeImpact` signature so the pipeline doesn't change when it lands.
 */
export function analyzeImpact(pullRequests: PullRequestDiff[]): ImpactedModule[] {
  const modules = new Map<string, { files: Set<string>; lines: number }>();

  for (const pr of pullRequests) {
    for (const f of pr.files) {
      const key = moduleOf(f.path);
      const entry = modules.get(key) ?? { files: new Set<string>(), lines: 0 };
      entry.files.add(f.path);
      entry.lines += f.additions + f.deletions;
      modules.set(key, entry);
    }
  }

  const rank: Record<Risk, number> = { high: 0, medium: 1, low: 2 };

  return [...modules.entries()]
    .map(([module, { files, lines }]) => {
      const risk = riskOf(files.size, lines);
      return {
        module,
        files: [...files],
        risk,
        reason: `${files.size} file(s), ${lines} line(s) changed`,
      };
    })
    .sort((a, b) => rank[a.risk] - rank[b.risk] || b.files.length - a.files.length);
}

function moduleOf(path: string): string {
  const dirs = path.split("/").slice(0, -1);
  return dirs.slice(0, 2).join("/") || "(root)";
}

function riskOf(fileCount: number, lines: number): Risk {
  if (lines >= 200 || fileCount >= 8) return "high";
  if (lines >= 50 || fileCount >= 3) return "medium";
  return "low";
}
