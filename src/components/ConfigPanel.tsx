import type { ConnectorState, PublicConfig } from "@/lib/public-config";
import { Alert, Badge, type Tone } from "./ui";

const stateTone: Record<ConnectorState, Tone> = {
  live: "success",
  sample: "info",
  fallback: "warning",
  missing: "danger",
};

const stateLabel: Record<ConnectorState, string> = {
  live: "Connected",
  sample: "Sample data",
  fallback: "Fallback",
  missing: "Not configured",
};

const yesNo = (ok: boolean) => (ok ? <Badge tone="success">Configured</Badge> : <Badge tone="danger">Not set</Badge>);

/** The preconfigured configuration (read from .env.local) and live connector status. */
export function ConfigPanel({ config, error }: { config: PublicConfig | null; error: string | null }) {
  if (error) return <Alert tone="danger">Could not load configuration: {error}</Alert>;
  if (!config) return <p className="text-sm text-slate-500">Loading configuration…</p>;

  const rows: [string, React.ReactNode][] = [
    ["Project", config.project ? `${config.project}${config.adoOrgUrl ? ` (${config.adoOrgUrl})` : ""}` : "—"],
    ["Azure PAT token", yesNo(config.adoPatConfigured)],
    ["GitHub token", yesNo(config.githubTokenConfigured)],
    ["Git repository", config.repository ?? "—"],
    [
      "Azure Test Plan / Suite",
      config.testPlanId || config.testSuiteId
        ? `Plan ${config.testPlanId ?? "—"} / Suite ${config.testSuiteId ?? "—"}`
        : "— (enter at upload)",
    ],
    ["Support document connector", config.supportDocs],
  ];

  return (
    <details className="group rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-5 py-3 text-sm">
        <span className="font-semibold">Preconfigured configuration</span>
        {config.mocked && <Badge tone="info">USE_MOCKS=true</Badge>}
        <span className="flex flex-wrap gap-1.5 sm:ml-auto">
          {config.connectors.map((c) => (
            <Badge key={c.id} tone={stateTone[c.state]}>
              {c.label}: {stateLabel[c.state]}
            </Badge>
          ))}
        </span>
      </summary>

      <div className="grid gap-6 border-t border-slate-200 px-5 py-4 text-sm md:grid-cols-2 dark:border-slate-800">
        <dl className="space-y-2">
          {rows.map(([label, value]) => (
            <div key={label} className="flex gap-3">
              <dt className="w-48 shrink-0 text-slate-500">{label}</dt>
              <dd className="min-w-0 break-words">{value}</dd>
            </div>
          ))}
        </dl>

        <ul className="space-y-2">
          {config.connectors.map((c) => (
            <li key={c.id}>
              <span className="font-medium">{c.label}</span>{" "}
              <Badge tone={stateTone[c.state]}>{stateLabel[c.state]}</Badge>
              <span className="block text-xs text-slate-500">{c.detail}</span>
              {c.state !== "live" && c.state !== "sample" && c.missing.length > 0 && (
                <span className="block text-xs text-slate-500">Set {c.missing.join(", ")} in .env.local</span>
              )}
            </li>
          ))}
        </ul>
      </div>

      <p className="border-t border-slate-200 px-5 py-2 text-xs text-slate-500 dark:border-slate-800">
        Values come from <code>.env.local</code> on the server; tokens are never sent to the browser. Restart{" "}
        <code>npm run dev</code> after changing them.
      </p>
    </details>
  );
}
