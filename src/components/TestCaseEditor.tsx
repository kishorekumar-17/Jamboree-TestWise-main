"use client";

import type { TestCase, TestStep } from "@/lib/domain";
import { cellCls, Field, inputCls, secondaryButtonCls } from "./ui";

/** Editable detailed test cases: title, preconditions, priority, tags and steps. */
export function TestCaseEditor(props: {
  testCases: TestCase[];
  onChange: (testCases: TestCase[]) => void;
  disabled?: boolean;
}) {
  const { testCases, onChange } = props;

  const update = (id: string, patch: Partial<TestCase>) =>
    onChange(testCases.map((tc) => (tc.scenarioId === id ? { ...tc, ...patch } : tc)));

  const updateStep = (tc: TestCase, index: number, patch: Partial<TestStep>) =>
    update(tc.scenarioId, { steps: tc.steps.map((s, i) => (i === index ? { ...s, ...patch } : s)) });

  return (
    <fieldset disabled={props.disabled} className="min-w-0 space-y-3">
      {testCases.map((tc, index) => (
        <details
          key={tc.scenarioId}
          open={index === 0}
          className="rounded-lg border border-slate-200 dark:border-slate-800"
        >
          <summary className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
            <span className="font-mono text-xs text-slate-500">{tc.scenarioId}</span>
            <span className="flex-1 font-medium">{tc.title || "(untitled)"}</span>
            <span className="text-xs text-slate-500">
              P{tc.priority} · {tc.steps.length} step{tc.steps.length === 1 ? "" : "s"}
            </span>
          </summary>

          <div className="space-y-3 border-t border-slate-200 p-3 dark:border-slate-800">
            <Field label="Title">
              <input
                className={inputCls}
                value={tc.title}
                onChange={(e) => update(tc.scenarioId, { title: e.target.value })}
              />
            </Field>

            <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
              <Field label="Preconditions">
                <textarea
                  rows={2}
                  className={inputCls}
                  value={tc.preconditions}
                  onChange={(e) => update(tc.scenarioId, { preconditions: e.target.value })}
                />
              </Field>
              <Field label="Priority">
                <select
                  className={inputCls}
                  value={tc.priority}
                  onChange={(e) => update(tc.scenarioId, { priority: Number(e.target.value) })}
                >
                  <option value={1}>1 – Critical</option>
                  <option value={2}>2 – High</option>
                  <option value={3}>3 – Medium</option>
                  <option value={4}>4 – Low</option>
                </select>
              </Field>
            </div>

            <Field label="Tags (comma-separated)">
              {/* Uncontrolled + keyed so typing commas isn't fought by re-splitting on every keystroke. */}
              <input
                key={tc.tags.join("|")}
                className={inputCls}
                defaultValue={tc.tags.join(", ")}
                onBlur={(e) =>
                  update(tc.scenarioId, {
                    tags: e.target.value
                      .split(",")
                      .map((t) => t.trim())
                      .filter(Boolean),
                  })
                }
              />
            </Field>

            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60">
                  <tr>
                    <th className="w-10 p-2">#</th>
                    <th className="p-2">Action</th>
                    <th className="p-2">Expected result</th>
                    <th className="w-10 p-2">
                      <span className="sr-only">Delete</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tc.steps.map((step, i) => (
                    <tr key={i} className="border-t border-slate-200 align-top dark:border-slate-800">
                      <td className="p-2 pt-3 text-xs text-slate-500">{i + 1}</td>
                      <td className="p-1">
                        <textarea
                          rows={2}
                          className={cellCls}
                          value={step.action}
                          onChange={(e) => updateStep(tc, i, { action: e.target.value })}
                        />
                      </td>
                      <td className="p-1">
                        <textarea
                          rows={2}
                          className={cellCls}
                          value={step.expected}
                          onChange={(e) => updateStep(tc, i, { expected: e.target.value })}
                        />
                      </td>
                      <td className="p-2 pt-3">
                        <button
                          type="button"
                          aria-label={`Delete step ${i + 1}`}
                          className="text-slate-400 hover:text-red-600 disabled:opacity-30"
                          disabled={tc.steps.length === 1}
                          onClick={() => update(tc.scenarioId, { steps: tc.steps.filter((_, j) => j !== i) })}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                className={secondaryButtonCls}
                onClick={() => update(tc.scenarioId, { steps: [...tc.steps, { action: "", expected: "" }] })}
              >
                + Add step
              </button>
              <button
                type="button"
                className="text-xs text-red-600 hover:underline"
                onClick={() => onChange(testCases.filter((t) => t.scenarioId !== tc.scenarioId))}
              >
                Remove test case
              </button>
              {tc.docRefs.length > 0 && (
                <span className="text-xs text-slate-500">Grounded in: {tc.docRefs.join("; ")}</span>
              )}
            </div>
          </div>
        </details>
      ))}
    </fieldset>
  );
}

/** Problems that would make the upload fail — checked before showing the preview. */
export function findTestCaseProblems(testCases: TestCase[]): string[] {
  const problems: string[] = [];
  for (const tc of testCases) {
    if (!tc.title.trim()) problems.push(`${tc.scenarioId}: the title is empty.`);
    if (tc.steps.length === 0) problems.push(`${tc.scenarioId}: add at least one step.`);
    tc.steps.forEach((s, i) => {
      if (!s.action.trim()) problems.push(`${tc.scenarioId} step ${i + 1}: the action is empty.`);
    });
  }
  return problems;
}
