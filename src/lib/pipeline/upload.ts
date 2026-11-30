import { getConfig } from "../config";
import type { TestCase, UploadedItem, UploadResult } from "../domain";
import { addTestCasesToSuite, createTestCase } from "../integrations/ado";
import { errorMessage } from "../json";
import { mockUpload } from "../mocks";

/**
 * Upload: create one ADO Test Case work item per test case (linked to the source
 * work item as "Tested By"), then add them all to the chosen plan/suite.
 * Returns the created Test Case IDs for the success message.
 */
export async function uploadTestCases(args: {
  testCases: TestCase[];
  workItemId: number;
  planId: number;
  suiteId: number;
}): Promise<UploadResult> {
  const { testCases, workItemId, planId, suiteId } = args;
  if (getConfig().USE_MOCKS) return mockUpload(testCases, planId, suiteId);

  // Sequential on purpose: keeps ADO rate limits happy and gives stable ordering.
  const items: UploadedItem[] = [];
  for (const tc of testCases) {
    const tags = [
      ...new Set([
        ...tc.tags.map((t) => t.trim()).filter(Boolean),
        "TestWise",
        tc.testType === "unit" ? "Unit Test" : "E2E Test",
      ]),
    ];
    try {
      const { id, url } = await createTestCase({ ...tc, tags }, workItemId);
      items.push({ scenarioId: tc.scenarioId, title: tc.title, testCaseId: id, url });
    } catch (err) {
      items.push({ scenarioId: tc.scenarioId, title: tc.title, error: errorMessage(err) });
    }
  }

  const createdIds = items.flatMap((i) => (i.testCaseId ? [i.testCaseId] : []));
  let suiteLinked = false;
  let suiteError: string | undefined;

  if (createdIds.length > 0) {
    try {
      await addTestCasesToSuite(planId, suiteId, createdIds);
      suiteLinked = createdIds.length === items.length;
    } catch (err) {
      suiteError = errorMessage(err);
    }
  }

  return { items, planId, suiteId, suiteLinked, suiteError, mocked: false };
}
