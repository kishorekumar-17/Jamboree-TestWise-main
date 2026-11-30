"use client";

import type { TestCase, UploadResult } from "@/lib/domain";
import { Alert, Badge, Field, inputCls, primaryButtonCls, secondaryButtonCls } from "./ui";

export type UploadStage = "preview" | "confirmed";

/** Preview grid → Confirm → Plan/Suite IDs → Upload → created Test Case IDs. */
export function UploadPanel(props: {
  testCases: TestCase[];
  stage: UploadStage;
  planId: string;
  suiteId: string;
  onPlanId: (v: string) => void;
  onSuiteId: (v: string) => void;
  onConfirm: () => void;
  onBack: () => void;
  onUpload: () => void;
  busy: boolean;
  result: UploadResult | null;
}) {
  const { testCases, stage, result } = props;
  const created = result?.items.filter((i) => i.testCaseId) ?? [];
  const failed = result?.items.filter((i) => i.error) ?? [];

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60">
            <tr>
              <th className="w-16 p-2">ID</th>
              <th className="p-2">Title</th>
              <th className="w-20 p-2">Type</th>
              <th className="w-20 p-2">Priority</th>
              <th className="w-20 p-2">Steps</th>
              <th className="p-2">Tags</th>
            </tr>
          </thead>
          <tbody>
            {testCases.map((tc) => (
              <tr key={tc.scenarioId} className="border-t border-slate-200 align-top dark:border-slate-800">
                <td className="p-2 font-mono text-xs text-slate-500">{tc.scenarioId}</td>
                <td className="p-2">
                  <details>
                    <summary className="cursor-pointer font-medium">{tc.title}</summary>
                    {tc.preconditions && (
                      <p className="mt-2 text-xs text-slate-500">Preconditions: {tc.preconditions}</p>
                    )}
                    <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs">
                      {tc.steps.map((s, i) => (
                        <li key={i}>
                          {s.action} <span className="text-slate-500">→ {s.expected}</span>
                        </li>
                      ))}
                    </ol>
                  </details>
                </td>
                <td className="p-2">
                  <Badge tone="info">{tc.testType === "unit" ? "Unit" : "E2E"}</Badge>
                </td>
                <td className="p-2">P{tc.priority}</td>
                <td className="p-2">{tc.steps.length}</td>
                <td className="p-2 text-xs text-slate-500">{tc.tags.join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {stage === "preview" && (
        <div className="flex flex-wrap items-center gap-3">
          <button className={primaryButtonCls} onClick={props.onConfirm}>
            Confirm
          </button>
          <button className={secondaryButtonCls} onClick={props.onBack}>
            Back to editing
          </button>
          <span className="text-xs text-slate-500">
            {testCases.length} test case{testCases.length === 1 ? "" : "s"} will be created.
          </span>
        </div>
      )}

      {stage === "confirmed" && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <Field label="Azure Test Plan ID">
              <input
                className={inputCls}
                inputMode="numeric"
                value={props.planId}
                onChange={(e) => props.onPlanId(e.target.value)}
              />
            </Field>
          </div>
          <div className="w-44">
            <Field label="Azure Test Suite ID">
              <input
                className={inputCls}
                inputMode="numeric"
                value={props.suiteId}
                onChange={(e) => props.onSuiteId(e.target.value)}
              />
            </Field>
          </div>
          <button className={primaryButtonCls} onClick={props.onUpload} disabled={props.busy || result !== null}>
            {props.busy ? "Uploading…" : result ? "Uploaded" : "Upload"}
          </button>
          <button className={secondaryButtonCls} onClick={props.onBack} disabled={props.busy}>
            Back to editing
          </button>
        </div>
      )}

      {result && created.length > 0 && (
        <Alert tone="success">
          <p className="font-semibold">
            ✅ {created.length} test case{created.length === 1 ? "" : "s"} created in Azure Test Plans (Plan{" "}
            {result.planId}, Suite {result.suiteId}){result.mocked ? " — sample mode, nothing was written to ADO" : ""}.
          </p>
          <p className="mt-1">
            Test Case ID{created.length === 1 ? "" : "s"}:{" "}
            {created.map((i, n) => (
              <span key={i.scenarioId}>
                {n > 0 && ", "}
                {i.url ? (
                  <a className="font-mono font-semibold underline" href={i.url} target="_blank" rel="noreferrer">
                    #{i.testCaseId}
                  </a>
                ) : (
                  <span className="font-mono font-semibold">#{i.testCaseId}</span>
                )}
              </span>
            ))}
          </p>
          <ul className="mt-2 space-y-0.5 text-xs">
            {created.map((i) => (
              <li key={i.scenarioId}>
                #{i.testCaseId} — {i.title}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {result && (failed.length > 0 || result.suiteError) && (
        <Alert tone="danger">
          {failed.length > 0 && (
            <>
              <p className="font-semibold">{failed.length} test case(s) could not be created:</p>
              <ul className="mt-1 list-disc pl-4">
                {failed.map((i) => (
                  <li key={i.scenarioId}>
                    {i.title}: {i.error}
                  </li>
                ))}
              </ul>
            </>
          )}
          {result.suiteError && (
            <p className="mt-1">
              The test cases were created but could not be added to suite {result.suiteId}: {result.suiteError}
            </p>
          )}
        </Alert>
      )}
    </div>
  );
}
