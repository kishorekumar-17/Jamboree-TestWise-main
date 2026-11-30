"use client";

import { categorySchema, type Category, type Scenario } from "@/lib/domain";
import { nextScenarioId } from "@/lib/ids";
import { Badge, cellCls, secondaryButtonCls } from "./ui";

export type ScenarioRow = Scenario & { selected: boolean };

const CATEGORIES = categorySchema.options;

/** Editable grid of test case summaries. Ticked rows go to "Generate Test Case". */
export function SummaryGrid(props: {
  rows: ScenarioRow[];
  onChange: (rows: ScenarioRow[]) => void;
  disabled?: boolean;
}) {
  const { rows, onChange } = props;
  const update = (id: string, patch: Partial<ScenarioRow>) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const allSelected = rows.length > 0 && rows.every((r) => r.selected);

  return (
    <fieldset disabled={props.disabled} className="min-w-0">
      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60">
            <tr>
              <th className="w-10 p-2">
                <input
                  type="checkbox"
                  aria-label="Select all scenarios"
                  checked={allSelected}
                  onChange={(e) => onChange(rows.map((r) => ({ ...r, selected: e.target.checked })))}
                />
              </th>
              <th className="w-16 p-2">ID</th>
              <th className="p-2">Title</th>
              <th className="p-2">Summary</th>
              <th className="w-36 p-2">Category</th>
              <th className="w-10 p-2">
                <span className="sr-only">Delete</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-200 align-top dark:border-slate-800">
                <td className="p-2 pt-3">
                  <input
                    type="checkbox"
                    aria-label={`Include ${r.id}`}
                    checked={r.selected}
                    onChange={(e) => update(r.id, { selected: e.target.checked })}
                  />
                </td>
                <td className="p-2 pt-3">
                  <span className="font-mono text-xs text-slate-500">{r.id}</span>
                  {r.possibleDuplicate && (
                    <span className="mt-1 block" title="A similar test case already exists in the target suite">
                      <Badge tone="warning">exists?</Badge>
                    </span>
                  )}
                </td>
                <td className="p-1">
                  <textarea
                    rows={2}
                    className={cellCls}
                    placeholder="Scenario title"
                    value={r.title}
                    onChange={(e) => update(r.id, { title: e.target.value })}
                  />
                </td>
                <td className="p-1">
                  <textarea
                    rows={2}
                    className={cellCls}
                    placeholder="What this scenario verifies"
                    value={r.summary}
                    onChange={(e) => update(r.id, { summary: e.target.value })}
                  />
                </td>
                <td className="p-1">
                  <select
                    className={cellCls}
                    value={r.category}
                    onChange={(e) => update(r.id, { category: e.target.value as Category })}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="p-2 pt-3">
                  <button
                    type="button"
                    aria-label={`Delete ${r.id}`}
                    className="text-slate-400 hover:text-red-600"
                    onClick={() => onChange(rows.filter((x) => x.id !== r.id))}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-sm text-slate-500">
                  No scenarios. Add a row or ask the AI chat for some.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        className={`${secondaryButtonCls} mt-2`}
        onClick={() =>
          onChange([
            ...rows,
            {
              id: nextScenarioId(rows.map((r) => r.id)),
              title: "",
              summary: "",
              category: "functional",
              selected: true,
            },
          ])
        }
      >
        + Add row
      </button>
    </fieldset>
  );
}
