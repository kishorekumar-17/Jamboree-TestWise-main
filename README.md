# TestWise AI

Autonomous test scope discovery and test case generation from an Azure DevOps work item, its code
changes on GitHub, and your support documentation.

## The workflow

1. **Analyze** — enter an Azure ID (bug, user story or task). TestWise reads the work item from Azure
   DevOps, reads its linked GitHub PRs through the **GitHub MCP server** (changed files, diffs and the
   changed files' source), and builds an impact map. With no linked PR it searches the configured
   repository for related code.
2. **Unit Test / E2E Test** — generate test case summaries of either kind into an **editable grid**.
   Edit cells, add or delete rows, tick the ones you want, and refine with the **AI chat**.
3. **Generate Test Case** — expand the ticked summaries into full test cases with steps. E2E steps are
   grounded in support docs from **Trimble Agent Studio – Vista Helper**; unit steps in the source code.
   Everything is editable, and the AI chat can refine it.
4. **Upload To Azure** → **Preview grid** → **Confirm** → enter the **Azure Test Plan ID** and
   **Azure Test Suite ID** (prefilled from config) → **Upload**. Each test case becomes an ADO Test Case
   linked to the work item ("Tested By"), is added to the suite, and the success message lists the
   **created Test Case IDs**.

## Quick start

Requires Node.js 20.9+.

```bash
npm install
npm run dev        # http://localhost:3000
```

It runs with **no credentials**: `USE_MOCKS=true` and `LLM_PROVIDER=mock` are the defaults, so every
step works on sample data (click **Use sample ID**). To go live, copy `.env.example` to `.env.local`,
fill it in, set `USE_MOCKS=false`, and restart.

| Script              | What it does                    |
| ------------------- | ------------------------------- |
| `npm run dev`       | Dev server                      |
| `npm run build`     | Production build                |
| `npm test`          | Unit tests (Vitest)             |
| `npm run lint`      | ESLint                          |
| `npm run typecheck` | `tsc --noEmit`                  |

## Preconfigured configuration

Set once in `.env.local` and shown (without secrets) in the **Preconfigured configuration** panel:

| Setting | Variables |
| --- | --- |
| Project | `ADO_ORG_URL`, `ADO_PROJECT` |
| Azure PAT token | `ADO_PAT` — Work Items (R/W), Test Management (R/W) |
| GitHub token | `GITHUB_TOKEN` — read access to Contents and Pull requests |
| Git repository | `GITHUB_REPO` (`owner/name`), `GITHUB_MCP_URL` |
| Azure Test Plan / Suite | `ADO_TEST_PLAN_ID`, `ADO_TEST_SUITE_ID` (defaults for upload + duplicate check) |
| Support document connector | `SUPPORT_DOCS_URL`, `SUPPORT_DOCS_TOKEN`, `SUPPORT_DOCS_AUTH_HEADER` |
| AI model | `LLM_PROVIDER`, `ANTHROPIC_API_KEY`, `LLM_MODEL` |

Tokens stay on the server; the browser only receives "configured / not set".

## Code map

```
src/
  app/api/
    config/                GET  preconfigured settings + connector status (no secrets)
    analyze/               POST work item → analysis (ticket, PRs, impact, code)
    summaries/             POST unit/E2E summaries; with feedback = AI-chat refinement
    testcases/generate/    POST summaries → detailed test cases
    testcases/refine/      POST AI-chat refinement of detailed test cases
    upload/                POST create ADO Test Cases + add to suite → Test Case IDs
  components/              Workbench (flow), ConfigPanel, SummaryGrid, TestCaseEditor,
                           ChatPanel, UploadPanel
  lib/
    integrations/ado.ts           Azure DevOps REST (work items, Test Plans)
    integrations/github-mcp.ts    GitHub MCP client
    integrations/support-docs.ts  Vista Helper connector (+ local markdown fallback)
    pipeline/                     analyze, summaries, testcases, upload
    domain.ts  config.ts  public-config.ts  llm.ts  mocks.ts
tests/                     Vitest — includes the MCP client against an in-memory MCP server
data/helpdocs/             local markdown docs (fallback / sample support docs)
```

## Status — what's verified and what isn't

- **Verified:** the whole flow in sample mode (both Unit and E2E, chat refinement keeping manual
  edits, upload returning Test Case IDs). Also typecheck, lint, the production build, and 20 unit tests.
  The GitHub MCP client is tested over the real MCP protocol against a fake server, for both the
  current (`pull_request_read`) and older (`get_pull_request_files`) tool names.
- **Not yet run against live services:** Azure DevOps, the hosted GitHub MCP server and the AI model.
  Expect to adjust details on first contact (custom ADO fields; org policy on the GitHub MCP server).
- **Vista Helper API contract is assumed.** TestWise sends `POST SUPPORT_DOCS_URL` with
  `{ "query", "limit" }` and reads the response leniently (document lists, `results`/`sources`
  wrappers, or an `answer`). Confirm against the real Agent Studio API and adjust
  `src/lib/integrations/support-docs.ts` — it falls back to local docs, with a warning, if the call fails.
- **Impact map is path-based** (directories + lines changed), not an AST dependency graph yet.
- **Tasks:** a Task's linked PRs and text are used; its parent user story is not fetched yet.

## Repository notes

`CODEOWNERS` is required by the `main` branch protection. `AGENTS.md` is generated by `next dev`.
Never commit `.env.local`.
