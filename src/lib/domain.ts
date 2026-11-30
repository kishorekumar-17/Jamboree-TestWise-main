import { z } from "zod";

/**
 * Domain model shared by the API routes, pipeline stages and UI.
 * Types are inferred from the zod schemas so validation and typing never drift.
 */

export const testTypeSchema = z.enum(["unit", "e2e"]);
export type TestType = z.infer<typeof testTypeSchema>;

// ---- Analysis: ADO work item + GitHub code -----------------------------------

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
  /** Bug, User Story, Task, … */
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

export const riskSchema = z.enum(["high", "medium", "low"]);
export type Risk = z.infer<typeof riskSchema>;

export const impactedModuleSchema = z.object({
  module: z.string(),
  files: z.array(z.string()),
  risk: riskSchema,
  reason: z.string(),
});
export type ImpactedModule = z.infer<typeof impactedModuleSchema>;

export const codeSnippetSchema = z.object({
  /** owner/name */
  repo: z.string(),
  path: z.string(),
  /** A file changed by a linked PR, or found by searching the configured repo. */
  source: z.enum(["pr", "search"]),
  content: z.string(),
  truncated: z.boolean(),
});
export type CodeSnippet = z.infer<typeof codeSnippetSchema>;

export const analysisSchema = z.object({
  workItem: workItemSchema,
  pullRequests: z.array(pullRequestDiffSchema),
  impact: z.array(impactedModuleSchema),
  codeContext: z.array(codeSnippetSchema),
  /** Non-fatal problems (e.g. a PR that couldn't be read) to show the user. */
  warnings: z.array(z.string()),
  /** True when the data came from built-in samples rather than live ADO/GitHub. */
  mocked: z.boolean(),
});
export type Analysis = z.infer<typeof analysisSchema>;

// ---- Test case summaries (editable grid) -------------------------------------

export const categorySchema = z.enum(["functional", "regression", "edge", "negative"]);
export type Category = z.infer<typeof categorySchema>;

export const scenarioSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  summary: z.string(),
  category: categorySchema,
  /** Set when a test case with a similar title already exists in the target suite. */
  possibleDuplicate: z.boolean().optional(),
});
export type Scenario = z.infer<typeof scenarioSchema>;

export interface SummariesResult {
  testType: TestType;
  ticketIntent: string;
  scenarios: Scenario[];
  /** The assistant's chat reply describing what it proposed or changed. */
  reply?: string;
  warnings: string[];
}

// ---- Detailed test cases (editable) ------------------------------------------

export const testStepSchema = z.object({
  action: z.string(),
  expected: z.string(),
});
export type TestStep = z.infer<typeof testStepSchema>;

export const testCaseSchema = z.object({
  scenarioId: z.string().min(1),
  testType: testTypeSchema,
  title: z.string().min(1),
  preconditions: z.string(),
  steps: z.array(testStepSchema).min(1),
  /** ADO priority: 1 (highest) – 4 (lowest). */
  priority: z.number().int().min(1).max(4),
  tags: z.array(z.string()),
  /** Support-doc sections the steps were grounded in. */
  docRefs: z.array(z.string()),
});
export type TestCase = z.infer<typeof testCaseSchema>;

export interface TestCasesResult {
  testCases: TestCase[];
  reply?: string;
  warnings: string[];
}

// ---- Upload to Azure Test Plans ----------------------------------------------

export interface UploadedItem {
  scenarioId: string;
  title: string;
  /** The created ADO Test Case work item ID. */
  testCaseId?: number;
  url?: string;
  error?: string;
}

export interface UploadResult {
  items: UploadedItem[];
  planId: number;
  suiteId: number;
  /** True when every created test case was added to the suite. */
  suiteLinked: boolean;
  suiteError?: string;
  mocked: boolean;
}
