"use client";

import { useEffect, useState } from "react";
import type {
  Analysis,
  Scenario,
  SummariesResult,
  TestCase,
  TestCasesResult,
  TestType,
  UploadResult,
} from "@/lib/domain";
import type { PublicConfig } from "@/lib/public-config";
import { errorText, getJson, postJson } from "./api-client";
import { ChatPanel, type ChatMessage } from "./ChatPanel";
import { ConfigPanel } from "./ConfigPanel";
import { SummaryGrid, type ScenarioRow } from "./SummaryGrid";
import { findTestCaseProblems, TestCaseEditor } from "./TestCaseEditor";
import { Alert, Badge, inputCls, primaryButtonCls, secondaryButtonCls, Section, Warnings } from "./ui";
import { UploadPanel, type UploadStage } from "./UploadPanel";

type Busy = "analyze" | "unit" | "e2e" | "refineSummaries" | "generate" | "refineCases" | "upload" | null;

const typeLabel: Record<TestType, string> = { unit: "Unit", e2e: "E2E" };

const riskTone = { high: "danger", medium: "warning", low: "success" } as const;

const toId = (s: string) => {
  const n = Number(s.trim());
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

const toScenario = ({ id, title, summary, category }: ScenarioRow): Scenario => ({ id, title, summary, category });

export function Workbench() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);

  // 1. Analyze
  const [workItemId, setWorkItemId] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);

  // 2. Summaries grid
  const [testType, setTestType] = useState<TestType | null>(null);
  const [ticketIntent, setTicketIntent] = useState("");
  const [rows, setRows] = useState<ScenarioRow[]>([]);
  const [summaryChat, setSummaryChat] = useState<ChatMessage[]>([]);
  const [summaryWarnings, setSummaryWarnings] = useState<string[]>([]);

  // 3. Detailed test cases
  const [testCases, setTestCases] = useState<TestCase[] | null>(null);
  const [caseChat, setCaseChat] = useState<ChatMessage[]>([]);
  const [caseWarnings, setCaseWarnings] = useState<string[]>([]);

  // 4. Upload
  const [uploadStage, setUploadStage] = useState<UploadStage | null>(null);
  const [planId, setPlanId] = useState("");
  const [suiteId, setSuiteId] = useState("");
  const [result, setResult] = useState<UploadResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    getJson<PublicConfig>("/api/config")
      .then((c) => {
        if (cancelled) return;
        setConfig(c);
        if (c.testPlanId) setPlanId(String(c.testPlanId));
        if (c.testSuiteId) setSuiteId(String(c.testSuiteId));
      })
      .catch((e) => !cancelled && setConfigError(errorText(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  async function run(kind: Exclude<Busy, null>, fn: () => Promise<void>, onError?: (message: string) => void) {
    setBusy(kind);
    setError(null);
    try {
      await fn();
    } catch (e) {
      if (onError) onError(errorText(e));
      else setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  function clearTestCases() {
    setTestCases(null);
    setCaseChat([]);
    setCaseWarnings([]);
    setUploadStage(null);
    setResult(null);
  }

  function clearSummaries() {
    setTestType(null);
    setTicketIntent("");
    setRows([]);
    setSummaryChat([]);
    setSummaryWarnings([]);
    clearTestCases();
  }

  function applySummaries(res: SummariesResult, previous: ScenarioRow[]) {
    const wasSelected = new Map(previous.map((r) => [r.id, r.selected]));
    setTicketIntent(res.ticketIntent);
    setRows(res.scenarios.map((s) => ({ ...s, selected: wasSelected.get(s.id) ?? !s.possibleDuplicate })));
    setSummaryWarnings(res.warnings);
  }

  /** Any change to the test cases invalidates an earlier confirmation. */
  function editTestCases(next: TestCase[]) {
    setTestCases(next);
    setUploadStage((s) => (s === "confirmed" ? "preview" : s));
  }

  // ---- Actions --------------------------------------------------------------

  function analyzeWorkItem() {
    const id = toId(workItemId);
    if (!id) return setError("Enter a valid Azure DevOps work item ID (bug, user story or task).");
    if ((rows.length > 0 || testCases) && !window.confirm("Analyze a new work item? Current summaries and test cases will be cleared.")) {
      return;
    }
    void run("analyze", async () => {
      setAnalysis(null);
      clearSummaries();
      setAnalysis(await postJson<Analysis>("/api/analyze", { workItemId: id }));
    });
  }

  function proposeSummaries(type: TestType) {
    if (!analysis) return;
    if (
      (rows.length > 0 || testCases) &&
      !window.confirm(`Create new ${typeLabel[type]} test summaries? Current summaries and test cases will be cleared.`)
    ) {
      return;
    }
    void run(type, async () => {
      clearSummaries();
      const res = await postJson<SummariesResult>("/api/summaries", { analysis, testType: type });
      setTestType(type);
      applySummaries(res, []);
      setSummaryChat(res.reply ? [{ role: "assistant", text: res.reply }] : []);
    });
  }

  function refineSummaries(text: string) {
    if (!analysis || !testType) return;
    setSummaryChat((c) => [...c, { role: "user", text }]);
    void run(
      "refineSummaries",
      async () => {
        const res = await postJson<SummariesResult>("/api/summaries", {
          analysis,
          testType,
          feedback: text,
          previous: rows.map(toScenario),
        });
        applySummaries(res, rows);
        setSummaryChat((c) => [
          ...c,
          { role: "assistant", text: res.reply ?? `Updated — ${res.scenarios.length} scenarios.` },
        ]);
      },
      (message) => setSummaryChat((c) => [...c, { role: "error", text: message }]),
    );
  }

  function generate() {
    if (!analysis || !testType) return;
    const chosen = rows.filter((r) => r.selected && r.title.trim());
    if (chosen.length === 0) return setError("Tick at least one scenario that has a title.");
    if (testCases && !window.confirm("Regenerate the test cases? Edits to the current test cases will be lost.")) return;

    void run("generate", async () => {
      clearTestCases();
      const res = await postJson<TestCasesResult>("/api/testcases/generate", {
        analysis,
        testType,
        scenarios: chosen.map(toScenario),
      });
      setTestCases(res.testCases);
      setCaseWarnings(res.warnings);
    });
  }

  function refineCases(text: string) {
    if (!analysis || !testType || !testCases?.length) return;
    setCaseChat((c) => [...c, { role: "user", text }]);
    void run(
      "refineCases",
      async () => {
        const res = await postJson<TestCasesResult>("/api/testcases/refine", {
          analysis,
          testType,
          testCases,
          feedback: text,
        });
        editTestCases(res.testCases);
        setCaseWarnings(res.warnings);
        setCaseChat((c) => [...c, { role: "assistant", text: res.reply ?? "Test cases updated." }]);
      },
      (message) => setCaseChat((c) => [...c, { role: "error", text: message }]),
    );
  }

  function openPreview() {
    if (!testCases?.length) return;
    const problems = findTestCaseProblems(testCases);
    if (problems.length > 0) return setError(`Fix these before uploading: ${problems.join(" ")}`);
    setError(null);
    setResult(null);
    setUploadStage("preview");
  }

  function confirmUpload() {
    setResult(null);
    setUploadStage("confirmed");
  }

  function upload() {
    if (!analysis || !testCases?.length) return;
    const plan = toId(planId);
    const suite = toId(suiteId);
    if (!plan || !suite) return setError("Enter a valid Azure Test Plan ID and Test Suite ID.");

    void run("upload", async () => {
      setResult(
        await postJson<UploadResult>("/api/upload", {
          testCases,
          workItemId: analysis.workItem.id,
          planId: plan,
          suiteId: suite,
        }),
      );
    });
  }

  // ---- Render ---------------------------------------------------------------

  const selectedCount = rows.filter((r) => r.selected && r.title.trim()).length;
  const working = busy !== null;

  return (
    <div className="space-y-6">
      <ConfigPanel config={config} error={configError} />

      {error && <Alert tone="danger">{error}</Alert>}

      <Section step={1} title="Analyze an Azure DevOps work item">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-xs font-medium text-slate-500">Azure ID (bug, user story or task)</span>
            <input
              className={`${inputCls} w-56`}
              inputMode="numeric"
              placeholder="e.g. 123456"
              value={workItemId}
              onChange={(e) => setWorkItemId(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !working && analyzeWorkItem()}
            />
          </label>
          <button className={primaryButtonCls} onClick={analyzeWorkItem} disabled={working}>
            {busy === "analyze" ? "Analyzing…" : "Analyze"}
          </button>
        </div>

        {analysis && (
          <div className="mt-5 space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div>
              <p className="flex flex-wrap items-center gap-2 font-medium">
                <Badge tone="info">{analysis.workItem.type}</Badge>
                {analysis.mocked ? (
                  <span>#{analysis.workItem.id}</span>
                ) : (
                  <a className="underline" href={analysis.workItem.url} target="_blank" rel="noreferrer">
                    #{analysis.workItem.id}
                  </a>
                )}
                <span>{analysis.workItem.title}</span>
                {analysis.mocked && <Badge tone="warning">Sample data</Badge>}
              </p>
              {analysis.workItem.description && (
                <p className="mt-1 line-clamp-3 text-sm text-slate-600 dark:text-slate-400">
                  {analysis.workItem.description}
                </p>
              )}
            </div>

            <div className="grid gap-4 text-sm md:grid-cols-3">
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Pull requests</p>
                <ul className="space-y-1">
                  {analysis.pullRequests.map((pr) => (
                    <li key={pr.ref.url}>
                      <a className="underline" href={pr.ref.url} target="_blank" rel="noreferrer">
                        {pr.ref.repo}#{pr.ref.number}
                      </a>{" "}
                      {pr.title} <span className="text-slate-500">({pr.files.length} files)</span>
                    </li>
                  ))}
                  {analysis.pullRequests.length === 0 && <li className="text-slate-500">None linked</li>}
                </ul>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Impacted modules</p>
                <ul className="space-y-1">
                  {analysis.impact.map((m) => (
                    <li key={m.module} className="flex items-start gap-2">
                      <Badge tone={riskTone[m.risk]}>{m.risk}</Badge>
                      <span className="font-mono text-xs">{m.module}</span>
                    </li>
                  ))}
                  {analysis.impact.length === 0 && <li className="text-slate-500">—</li>}
                </ul>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Code analyzed</p>
                <ul className="space-y-1">
                  {analysis.codeContext.map((c) => (
                    <li key={`${c.repo}:${c.path}`} className="font-mono text-xs">
                      {c.path}
                      {c.source === "search" && <span className="text-slate-500"> (search)</span>}
                      {c.truncated && <span className="text-slate-500"> (truncated)</span>}
                    </li>
                  ))}
                  {analysis.codeContext.length === 0 && <li className="text-slate-500">—</li>}
                </ul>
              </div>
            </div>

            <Warnings items={analysis.warnings} />

            <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <span className="text-sm text-slate-600 dark:text-slate-300">Generate test case summaries:</span>
              <button className={primaryButtonCls} onClick={() => proposeSummaries("unit")} disabled={working}>
                {busy === "unit" ? "Generating…" : "Unit Test"}
              </button>
              <button className={primaryButtonCls} onClick={() => proposeSummaries("e2e")} disabled={working}>
                {busy === "e2e" ? "Generating…" : "E2E Test"}
              </button>
            </div>
          </div>
        )}
      </Section>

      {testType && (
        <Section
          step={2}
          title={`${typeLabel[testType]} test case summaries`}
          actions={
            <button className={primaryButtonCls} onClick={generate} disabled={working || selectedCount === 0}>
              {busy === "generate"
                ? "Generating…"
                : `Generate Test Case${selectedCount === 1 ? "" : "s"} (${selectedCount})`}
            </button>
          }
        >
          {ticketIntent && (
            <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
              <span className="font-semibold">Ticket intent:</span> {ticketIntent}
            </p>
          )}
          <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
            <SummaryGrid rows={rows} onChange={setRows} disabled={working} />
            <ChatPanel
              title="Refine summaries with AI"
              hint='Edit the grid directly, or ask e.g. "add a negative case for an expired session" or "merge S2 and S5".'
              placeholder="Ask TestWise to change the summaries…"
              messages={summaryChat}
              busy={busy === "refineSummaries"}
              disabled={working && busy !== "refineSummaries"}
              onSend={refineSummaries}
            />
          </div>
          <div className="mt-4">
            <Warnings items={summaryWarnings} />
          </div>
        </Section>
      )}

      {testType && testCases && (
        <Section
          step={3}
          title={`${typeLabel[testType]} test cases`}
          actions={
            <button
              className={primaryButtonCls}
              onClick={openPreview}
              disabled={working || testCases.length === 0 || uploadStage !== null}
            >
              Upload To Azure
            </button>
          }
        >
          <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
            <div>
              {testCases.length > 0 ? (
                <TestCaseEditor
                  testCases={testCases}
                  onChange={editTestCases}
                  disabled={working || uploadStage === "confirmed"}
                />
              ) : (
                <p className="text-sm text-slate-500">All test cases were removed. Generate them again from step 2.</p>
              )}
            </div>
            <ChatPanel
              title="Refine test cases with AI"
              hint='Edit any field directly, or ask e.g. "add a step to verify the audit log" or "make S3 priority 1".'
              placeholder="Ask TestWise to change the test cases…"
              messages={caseChat}
              busy={busy === "refineCases"}
              disabled={testCases.length === 0 || uploadStage === "confirmed" || (working && busy !== "refineCases")}
              onSend={refineCases}
            />
          </div>
          <div className="mt-4">
            <Warnings items={caseWarnings} />
          </div>
        </Section>
      )}

      {testCases && uploadStage && (
        <Section
          step={4}
          title="Preview & upload to Azure Test Plans"
          actions={
            uploadStage === "preview" ? (
              <span className="text-xs text-slate-500">Review, then confirm to choose the plan and suite.</span>
            ) : undefined
          }
        >
          <UploadPanel
            testCases={testCases}
            stage={uploadStage}
            planId={planId}
            suiteId={suiteId}
            onPlanId={setPlanId}
            onSuiteId={setSuiteId}
            onConfirm={confirmUpload}
            onBack={() => setUploadStage(null)}
            onUpload={upload}
            busy={busy === "upload"}
            result={result}
          />
        </Section>
      )}

      {!analysis && !working && (
        <p className="text-center text-xs text-slate-500">
          Enter a work item ID and click <span className="font-semibold">Analyze</span> to start.{" "}
          <button className={`${secondaryButtonCls} ml-2 px-2 py-1 text-xs`} onClick={() => setWorkItemId("12345")}>
            Use sample ID
          </button>
        </p>
      )}
    </div>
  );
}
