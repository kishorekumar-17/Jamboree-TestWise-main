import { getConfig } from "../config";
import type { PublishedItem, PublishResult, TestCase } from "../domain";
import { addTestCasesToSuite, createTestCase } from "../integrations/ado";
import { mockPublish } from "../mocks";

/** Stage 5: create Test Case work items (linked to the source ticket) and add them to a suite. */
export async function publishTestCases(args: {
  testCases: TestCase[];
  workItemId: number;
  planId: number;
  suiteId: number;
}): Promise<PublishResult> {
  const { testCases, workItemId, planId, suiteId } = args;
  if (getConfig().USE_MOCKS) return mockPublish(testCases);

  // Sequential on purpose: keeps ADO rate limits happy and gives stable ordering.
  const items: PublishedItem[] = [];
  for (const tc of testCases) {
    try {
      const { id, url } = await createTestCase(tc, workItemId);
      items.push({ scenarioId: tc.scenarioId, title: tc.title, workItemId: id, url });
    } catch (err) {
      items.push({
        scenarioId: tc.scenarioId,
        title: tc.title,
        error: err instanceof Error ? err.message : "Unknown error",
      });
    }
  }

  const createdIds = items.flatMap((i) => (i.workItemId ? [i.workItemId] : []));
  let suiteLinked = false;
  let suiteError: string | undefined;

  if (createdIds.length > 0) {
    try {
      await addTestCasesToSuite(planId, suiteId, createdIds);
      suiteLinked = createdIds.length === items.length;
    } catch (err) {
      suiteError = err instanceof Error ? err.message : "Unknown error";
    }
  }

  return { items, suiteLinked, suiteError, mocked: false };
}
