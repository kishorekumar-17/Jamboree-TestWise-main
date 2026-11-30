"use client";

import { useState } from "react";
import type {
  IngestResult,
  PublishResult,
  Scenario,
  ScopeProposal,
  TestCase,
} from "@/lib/domain";

type Busy = "ingest" | "scope" | "generate" | "publish" | null;
type ChatMessage = { role: "user" | "assistant"; text: string };

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

const toId = (s: string) => {
  const n = Number(s);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

const inputCls =
  "rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const buttonCls =
  "rounded-md bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50";
const cardCls =
  "rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/60";

function Section({ step, title, children }: { step: number; title: string; children: React.ReactNode }) {
  return (
    <section className={cardCls}>
      <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-600 text-xs text-white">
          {step}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

const riskColor = {
  high: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
  medium: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  low: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
} as const;

export function Workbench() {
  const [adoId, setAdoId] = useState("");
  const [planId, setPlanId] = useState("");
  const [suiteId, setSuiteId] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);

  const [ingest, setIngest] = useState<IngestResult | null>(null);
  const [scope, setScope] = useState<ScopeProposal | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [feedback, setFeedback] = useState("");
  const [testCases, setTestCases] = useState<TestCase[] | null>(null);
  const [published, setPublished] = useState<PublishResult | null>(null);

  async function run(kind: Exclude<Busy, null>, fn: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  const scopeRequest = (extra: object) => ({
    ...extra,
    planId: toId(planId),
    suiteId: toId(suiteId),
  });

  function start() {
    const id = toId(adoId);
    if (!id) return setError("Enter a valid ADO work item ID.");

    void run("ingest", async () => {
      setScope(null);
      setTestCases(null);
      setPublished(null);
      setChat([]);

      const result = await post<IngestResult>("/api/ingest", { adoId: id });
      setIngest(result);

      const proposal = await post<ScopeProposal>("/api/scope", scopeRequest({ ingest: result }));
      setScope(proposal);
      setSelected(Object.fromEntries(proposal.scenarios.map((s) => [s.id, !s.possibleDuplicate])));
    });
  }

  function refine() {
    const message = feedback.trim();
    if (!ingest || !scope || !message) return;

    void run("scope", async () => {
      setChat((c) => [...c, { role: "user", text: message }]);
      setFeedback("");

      const proposal = await post<ScopeProposal>(
        "/api/scope",
        scopeRequest({ ingest, feedback: message, previous: scope.scenarios }),
      );
      setScope(proposal);
      setSelected((prev) => {
        const next = { ...prev };
        for (const s of proposal.scenarios) next[s.id] ??= !s.possibleDuplicate;
        return next;
      });
      setChat((c) => [
        ...c,
        { role: "assistant", text: `Scope updated — now ${proposal.scenarios.length} scenarios.` },
      ]);
    });
  }

  function generate() {
    if (!ingest || !scope) return;
    const scenarios: Scenario[] = scope.scenarios.filter((s) => selected[s.id]);
    if (scenarios.length === 0) return setError("Select at least one scenario to generate.");

    void run("generate", async () => {
      setPublished(null);
      const res = await post<{ testCases: TestCase[] }>("/api/generate", { ingest, scenarios });
      setTestCases(res.testCases);
    });
  }

  function publish() {
    const plan = toId(planId);
    const suite = toId(suiteId);
    if (!ingest || !testCases?.length) return;
    if (!plan || !suite) return setError("Enter the Test Plan ID and Suite ID to publish to.");

    void run("publish", async () => {
      setPublished(
        await post<PublishResult>("/api/publish", {
          testCases,
          workItemId: ingest.workItem.id,
          planId: plan,
          suiteId: suite,
        }),
      );
    });
  }

  const selectedCount = scope?.scenarios.filter((s) => selected[s.id]).length ?? 0;

  return (
    <div className="space-y-6">
      <Section step={1} title="Start from an ADO ticket">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-slate-500">Work item ID</span>
            <input
              className={`${inputCls} w-40`}
              inputMode="numeric"
              placeholder="e.g. 123456"
              value={adoId}
              onChange={(e) => setAdoId(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && start()}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-500">Test Plan ID (optional until publish)</span>
            <input className={`${inputCls} w-40`} inputMode="numeric" value={planId} onChange={(e) => setPlanId(e.target.value)} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-500">Suite ID</span>
            <input className={`${inputCls} w-32`} inputMode="numeric" value={suiteId} onChange={(e) => setSuiteId(e.target.value)} />
          </label>
          <button className={buttonCls} onClick={start} disabled={busy !== null}>
            {busy === "ingest" ? "Analysing…" : "Analyse ticket"}
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
            {error}
          </p>
        )}
      </Section>

      {ingest && (
        <Section step={2} title="Ticket & impact map">
          {ingest.mocked && (
            <p className="mb-3 inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              Sample data (USE_MOCKS=true)
            </p>
          )}
          <p className="font-medium">
            #{ingest.workItem.id} · {ingest.workItem.type} · {ingest.workItem.title}
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{ingest.workItem.description}</p>
          <ul className="mt-4 space-y-2">
            {ingest.impact.map((m) => (
              <li key={m.module} className="flex items-start gap-3 text-sm">
                <span className={`rounded px-2 py-0.5 text-xs font-semibold uppercase ${riskColor[m.risk]}`}>{m.risk}</span>
                <span>
                  <span className="font-mono">{m.module}</span>
                  <span className="text-slate-500"> — {m.reason}</span>
                </span>
              </li>
            ))}
            {ingest.impact.length === 0 && (
              <li className="text-sm text-slate-500">No linked pull requests found on this ticket.</li>
            )}
          </ul>
        </Section>
      )}

      {scope && (
        <Section step={3} title="Checkpoint 1 — review the scope">
          <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
            <span className="font-semibold">Ticket intent:</span> {scope.ticketIntent}
          </p>
          <ul className="space-y-2">
            {scope.scenarios.map((s) => (
              <li key={s.id}>
                <label className="flex cursor-pointer items-start gap-3 rounded-md border border-slate-200 p-3 text-sm dark:border-slate-800">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={!!selected[s.id]}
                    onChange={(e) => setSelected((p) => ({ ...p, [s.id]: e.target.checked }))}
                  />
                  <span className="flex-1">
                    <span className="font-medium">{s.title}</span>
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {s.category}
                    </span>
                    {s.possibleDuplicate && (
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                        similar test exists
                      </span>
                    )}
                    <span className="block text-slate-500">{s.rationale}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>

          {chat.length > 0 && (
            <ul className="mt-4 space-y-1 text-sm">
              {chat.map((m, i) => (
                <li key={i} className={m.role === "user" ? "text-sky-700 dark:text-sky-300" : "text-slate-500"}>
                  <span className="font-semibold">{m.role === "user" ? "You" : "TestWise"}:</span> {m.text}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex gap-2">
            <input
              className={`${inputCls} flex-1`}
              placeholder='Refine the scope, e.g. "add a case for exporting 10,000+ rows"'
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && refine()}
            />
            <button className={buttonCls} onClick={refine} disabled={busy !== null || !feedback.trim()}>
              {busy === "scope" ? "Updating…" : "Send"}
            </button>
          </div>

          <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button className={buttonCls} onClick={generate} disabled={busy !== null || selectedCount === 0}>
              {busy === "generate" ? "Generating…" : `Approve & generate ${selectedCount} test case${selectedCount === 1 ? "" : "s"}`}
            </button>
          </div>
        </Section>
      )}

      {testCases && (
        <Section step={4} title="Review & publish to Azure Test Plans">
          <ul className="space-y-2">
            {testCases.map((tc) => (
              <li key={tc.scenarioId} className="rounded-md border border-slate-200 dark:border-slate-800">
                <details>
                  <summary className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                    <span className="flex-1 font-medium">{tc.title}</span>
                    <span className="text-xs text-slate-500">P{tc.priority} · {tc.steps.length} steps</span>
                  </summary>
                  <div className="space-y-2 border-t border-slate-200 px-3 py-3 text-sm dark:border-slate-800">
                    <p className="text-slate-500">
                      <span className="font-semibold">Preconditions:</span> {tc.preconditions}
                    </p>
                    <ol className="list-decimal space-y-1 pl-5">
                      {tc.steps.map((s, i) => (
                        <li key={i}>
                          {s.action} <span className="text-slate-500">→ {s.expected}</span>
                        </li>
                      ))}
                    </ol>
                    {tc.helpDocRefs.length > 0 && (
                      <p className="text-xs text-slate-500">Grounded in: {tc.helpDocRefs.join("; ")}</p>
                    )}
                    <button
                      className="text-xs text-red-600 hover:underline"
                      onClick={() => setTestCases((all) => all?.filter((t) => t.scenarioId !== tc.scenarioId) ?? null)}
                    >
                      Remove from export
                    </button>
                  </div>
                </details>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex items-center gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button className={buttonCls} onClick={publish} disabled={busy !== null || testCases.length === 0}>
              {busy === "publish" ? "Publishing…" : `Publish ${testCases.length} to Azure Test Plans`}
            </button>
            <span className="text-xs text-slate-500">Uses the Test Plan and Suite IDs above.</span>
          </div>

          {published && (
            <div className="mt-4 text-sm">
              {published.mocked && <p className="mb-1 text-amber-700 dark:text-amber-300">Mock publish — nothing was written to ADO.</p>}
              <ul className="space-y-1">
                {published.items.map((i) => (
                  <li key={i.scenarioId}>
                    {i.error ? (
                      <span className="text-red-600">✗ {i.title}: {i.error}</span>
                    ) : (
                      <span>
                        ✓ {i.title} —{" "}
                        {i.url && i.url !== "#" ? (
                          <a className="text-sky-600 underline" href={i.url} target="_blank" rel="noreferrer">
                            #{i.workItemId}
                          </a>
                        ) : (
                          <span>#{i.workItemId}</span>
                        )}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {published.suiteError && <p className="mt-2 text-red-600">Could not add to suite: {published.suiteError}</p>}
            </div>
          )}
        </Section>
      )}
    </div>
  );
}
