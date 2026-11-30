import { Workbench } from "@/components/Workbench";

export default function Home() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-sky-600">Autonomous QA co-pilot</p>
        <h1 className="text-3xl font-bold tracking-tight">TestWise AI</h1>
        <p className="mt-1 text-slate-500 dark:text-slate-400">
          From an Azure DevOps work item and its code changes to reviewed unit or E2E test cases in Azure Test
          Plans.
        </p>
      </header>
      <Workbench />
    </main>
  );
}
