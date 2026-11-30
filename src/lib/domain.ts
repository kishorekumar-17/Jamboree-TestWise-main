import { z } from "zod";

/**
 * Domain model shared by the API routes, pipeline stages and UI.
 * Types are inferred from the zod schemas so validation and typing never drift.
 */

// ---- Ingestion: ADO ticket + GitHub PRs -------------------------------------

export const pullRequestRefSchema = z.object({
  owner: z.string(),
  repo: z.string(),
  number: z.number().int(),
  url: z.string(),
});
export type PullRequestRef = z.infer<typeof pullRequestRefSchema>;

export const changedFileSchema = z.object({
  path: z.string(),
  status: z.string(),
  additions: z.number(),
  deletions: z.number(),
  patch: z.string().optional(),
});
export type ChangedFile = z.infer<typeof changedFileSchema>;

export const pullRequestDiffSchema = z.object({
  ref: pullRequestRefSchema,
  title: z.string(),
  files: z.array(changedFileSchema),
});
export type PullRequestDiff = z.infer<typeof pullRequestDiffSchema>;

export const workItemSchema = z.object({
  id: z.number().int(),
  type: z.string(),
  title: z.string(),
  description: z.string(),
  acceptanceCriteria: z.string(),
  /** Developer comments / discussion on the ticket. */
  devNotes: z.array(z.string()),
  url: z.string(),
  pullRequests: z.array(pullRequestRefSchema),
});
export type WorkItem = z.infer<typeof workItemSchema>;

// ---- Impact map -------------------------------------------------------------

export const riskSchema = z.enum(["high", "medium", "low"]);
export type Risk = z.infer<typeof riskSchema>;

export const impactedModuleSchema = z.object({
  module: z.string(),
  files: z.array(z.string()),
  risk: riskSchema,
  reason: z.string(),
});
export type ImpactedModule = z.infer<typeof impactedModuleSchema>;

export const ingestResultSchema = z.object({
  workItem: workItemSchema,
  pullRequests: z.array(pullRequestDiffSchema),
  impact: z.array(impactedModuleSchema),
  /** True when the data came from built-in samples rather than live ADO/GitHub. */
  mocked: z.boolean(),
});
export type IngestResult = z.infer<typeof ingestResultSchema>;

// ---- Checkpoint 1: scope (titles only) ---------------------------------------

export const scenarioSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.enum(["functional", "regression", "edge", "negative"]),
  rationale: z.string(),
  /** Set when an existing test case in the target suite has a similar title. */
  possibleDuplicate: z.boolean().optional(),
});
export type Scenario = z.infer<typeof scenarioSchema>;

export const scopeProposalSchema = z.object({
  ticketIntent: z.string(),
  scenarios: z.array(scenarioSchema),
});
export type ScopeProposal = z.infer<typeof scopeProposalSchema>;

// ---- Generation: full test cases --------------------------------------------

export const testStepSchema = z.object({
  action: z.string(),
  expected: z.string(),
});
export type TestStep = z.infer<typeof testStepSchema>;

export const testCaseSchema = z.object({
  scenarioId: z.string(),
  title: z.string(),
  preconditions: z.string(),
  steps: z.array(testStepSchema).min(1),
  /** ADO priority: 1 (highest) – 4 (lowest). */
  priority: z.number().int().min(1).max(4),
  tags: z.array(z.string()),
  /** HelpDoc sections the steps were grounded in, e.g. "export.md › Exporting a grid". */
  helpDocRefs: z.array(z.string()),
});
export type TestCase = z.infer<typeof testCaseSchema>;

// ---- Export: publish to Azure Test Plans -------------------------------------

export const publishedItemSchema = z.object({
  scenarioId: z.string(),
  title: z.string(),
  workItemId: z.number().int().optional(),
  url: z.string().optional(),
  error: z.string().optional(),
});
export type PublishedItem = z.infer<typeof publishedItemSchema>;

export const publishResultSchema = z.object({
  items: z.array(publishedItemSchema),
  /** True when all created test cases were added to the requested suite. */
  suiteLinked: z.boolean(),
  suiteError: z.string().optional(),
  mocked: z.boolean(),
});
export type PublishResult = z.infer<typeof publishResultSchema>;
