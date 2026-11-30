import { z } from "zod";
import { getConfig } from "../config";
import {
  scenarioSchema,
  type IngestResult,
  type Scenario,
  type ScopeProposal,
} from "../domain";
import { listSuiteTestCaseTitles } from "../integrations/ado";
import { getLlm } from "../llm";
import { mockScope } from "../mocks";
import { describeIngest } from "./context";

const llmScopeSchema = z.object({
  ticketIntent: z.string(),
  scenarios: z.array(scenarioSchema.omit({ possibleDuplicate: true })),
});

const SYSTEM = `You are a senior QA engineer planning test coverage for a software change.
Given a ticket, its pull-request changes and an impact map, decide WHAT should be tested.
Output scenario TITLES ONLY — no steps. Cover: the ticket's acceptance criteria (functional),
regressions in impacted modules (regression), boundary cases (edge) and failure paths (negative).
Be specific to this change; avoid generic scenarios.

JSON shape:
{ "ticketIntent": string (one or two sentences),
  "scenarios": [{ "id": "S1", "title": string, "category": "functional"|"regression"|"edge"|"negative", "rationale": string }] }`;

/**
 * Checkpoint 1: propose (or refine) the test scope as titles only.
 * `previous` + `feedback` implement the conversational refinement loop.
 */
export async function proposeScope(args: {
  ingest: IngestResult;
  feedback?: string;
  previous?: Scenario[];
  planId?: number;
  suiteId?: number;
}): Promise<ScopeProposal> {
  const { ingest, feedback, previous, planId, suiteId } = args;

  const llm = getLlm();
  const proposal: ScopeProposal = llm
    ? await llm.completeJson({
        system: SYSTEM,
        prompt: [
          describeIngest(ingest),
          previous?.length
            ? `## Current scope (keep ids stable; apply the reviewer's request)\n${JSON.stringify(
                previous.map(({ id, title, category, rationale }) => ({ id, title, category, rationale })),
              )}`
            : "",
          feedback ? `## Reviewer request\n${feedback}` : "",
        ]
          .filter(Boolean)
          .join("\n\n"),
        schema: llmScopeSchema,
      })
    : mockScope({ ingest, feedback, previous });

  return { ...proposal, scenarios: await flagDuplicates(proposal.scenarios, planId, suiteId) };
}

/** Marks scenarios whose title closely matches a test already in the target suite. */
async function flagDuplicates(
  scenarios: Scenario[],
  planId?: number,
  suiteId?: number,
): Promise<Scenario[]> {
  if (getConfig().USE_MOCKS || !planId || !suiteId) return scenarios;

  let existing: string[];
  try {
    existing = (await listSuiteTestCaseTitles(planId, suiteId)).map(normalize);
  } catch (err) {
    console.warn("Skipping duplicate detection:", err);
    return scenarios;
  }

  return scenarios.map((s) => {
    const title = normalize(s.title);
    const possibleDuplicate = existing.some((e) => e === title || e.includes(title) || title.includes(e));
    return { ...s, possibleDuplicate };
  });
}

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
