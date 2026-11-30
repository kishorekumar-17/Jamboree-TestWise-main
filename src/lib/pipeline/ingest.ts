import { getConfig } from "../config";
import type { IngestResult } from "../domain";
import { analyzeImpact } from "../impact";
import { getWorkItem } from "../integrations/ado";
import { getPullRequestDiff } from "../integrations/github";
import { mockIngest } from "../mocks";

/** Stage 1–2: fetch the ADO ticket + linked GitHub PR diffs, then build the impact map. */
export async function ingest(adoId: number): Promise<IngestResult> {
  if (getConfig().USE_MOCKS) return mockIngest(adoId);

  const workItem = await getWorkItem(adoId);
  const pullRequests = await Promise.all(workItem.pullRequests.map(getPullRequestDiff));

  return {
    workItem,
    pullRequests,
    impact: analyzeImpact(pullRequests),
    mocked: false,
  };
}
