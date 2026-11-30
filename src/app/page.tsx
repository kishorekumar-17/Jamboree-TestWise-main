import { Workbench } from "@/components/Workbench";

export default function Home() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <header className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-sky-600">
          Autonomous QA co-pilot
        </p>
        <h1 className="text-3xl font-bold tracking-tight">TestWise AI</h1>
        <p className="mt-1 text-slate-500 dark:text-slate-400">
          From an Azure DevOps ticket and its PR diffs to reviewed, HelpDoc-grounded test cases in
          Azure Test Plans.
        </p>
      </header>
      <Workbench />
    </main>
  );
}
