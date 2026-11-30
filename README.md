# TestWise AI

Autonomous test scope discovery and test case generation, powered by code diffs and help documentation.

Give it an Azure DevOps work item ID. It pulls the ticket and linked GitHub PR diffs, maps the impacted
modules, proposes a **title-only test scope** for human approval, then expands the approved scenarios into
full test cases grounded in your HelpDocs and publishes them to Azure Test Plans — linked back to the ticket.

## Quick start

Requires Node.js 20.9+ (`.nvmrc` pins 22).

```bash
npm install
npm run dev        # http://localhost:3000
```

It runs out of the box with **no credentials**: `USE_MOCKS` defaults to `true`, which swaps ADO and GitHub
for built-in sample data, and `LLM_PROVIDER` defaults to `mock`. Enter any work item ID to walk the whole flow.

To go live, copy `.env.example` to `.env.local` and fill in the values (see below).

| Script              | What it does                 |
| ------------------- | ---------------------------- |
| `npm run dev`       | Dev server                   |
| `npm run build`     | Production build             |
| `npm run lint`      | ESLint (Next.js config)      |
| `npm run typecheck` | `tsc --noEmit`               |

## How it maps to the proposal

| Stage (deck)        | Code                                                            |
| ------------------- | --------------------------------------------------------------- |
| 1. Ingestion        | `src/lib/pipeline/ingest.ts`, `src/lib/integrations/{ado,github}.ts` |
| 2. Impact map       | `src/lib/impact.ts`                                             |
| 3. Checkpoint 1     | `src/lib/pipeline/scope.ts` (titles only + chat refinement + duplicate flagging) |
| 4. RAG synthesizer  | `src/lib/pipeline/generate.ts`, `src/lib/helpdocs.ts`           |
| 5. 1-click sync     | `src/lib/pipeline/publish.ts`, `src/lib/integrations/ado.ts`    |

```
src/
  app/
    page.tsx, layout.tsx      UI shell
    api/{ingest,scope,generate,publish}/route.ts   one route per pipeline stage
  components/Workbench.tsx    the 4-step workflow UI
  lib/
    domain.ts                 zod schemas + inferred types (single source of truth)
    config.ts                 validated env config
    llm.ts                    provider-agnostic LLM client (mock | anthropic)
    mocks.ts                  sample data for USE_MOCKS=true
    pipeline/                 the five stages
    integrations/             Azure DevOps + GitHub REST clients
data/helpdocs/                markdown help guides (RAG source)
```

The API is stateless: the client sends the ingest result back with each `/scope` and `/generate` call.

## Configuration

All settings are in `.env.example`.

| Variable | Purpose |
| --- | --- |
| `USE_MOCKS` | `true` = sample ADO/GitHub data and a mock publish. Set `false` for live integrations. |
| `ADO_ORG_URL`, `ADO_PROJECT`, `ADO_PAT` | Azure DevOps. PAT needs Work Items (R/W) and Test Management (R/W). |
| `GITHUB_TOKEN`, `GITHUB_API_URL` | PR diffs. Token needs read access to the repos. |
| `LLM_PROVIDER` | `mock` or `anthropic`. Add providers in `src/lib/llm.ts`. |
| `ANTHROPIC_API_KEY`, `LLM_MODEL` | Used when `LLM_PROVIDER=anthropic`. |
| `HELPDOCS_DIR` | Folder of `.md` help guides (default `data/helpdocs`). |

## Status — what's real and what's a first cut

- **Working end to end in mock mode:** ingest → scope → chat refinement → generate → publish.
- **Live ADO / GitHub / LLM code is written against the public API docs but has not yet been run against real
  services.** Expect to tune field names (e.g. custom ADO fields, how GitHub PRs are linked on your tickets).
- **Impact map is path-based** (first two directory levels = module, risk from lines/files changed). The
  proposal's AST dependency graph is the planned upgrade; `analyzeImpact` keeps its signature for that swap.
- **HelpDoc retrieval is keyword-scored**, not vector search. `searchHelpDocs` is the seam for an embeddings store.
- **Existing-test awareness** is limited to flagging scenarios whose title matches a test already in the target
  suite. Few-shot style cloning from existing tests is not built yet.
- No tests yet — Vitest is the suggested starting point (`buildStepsXml`, `analyzeImpact` and `chunkMarkdown`
  are pure and easy to cover first).

## Repository notes

`CODEOWNERS` is required by the `main` branch protection (code-owner review). Don't commit `.env.local`.
