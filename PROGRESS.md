# PM Workbench — build progress

Last updated: 2026-11-16 — complete; reviewed, redesigned, and now checkable from outside the repository

## Status

| Milestone | Scope | Status |
|---|---|---|
| M1 | Foundation: data model + migrations, project CRUD, evidence ingestion + workspace, ReviewFlow seed | **complete** |
| M2 | Workflow A end to end: orchestrator, run/stage persistence, demo provider + fixtures, deterministic checks, Review agent, findings screen | **complete** |
| M3 | Decisions and deliverables: editor, versions, accept flow, staleness, Markdown export, run history | **complete** |
| M4 | Workflows B and C: proposed-plan labelling, code-computed evaluation metrics | **complete** |
| M5 | Breadth and handover: remaining templates, live Anthropic adapter, recorded-run script, static portfolio export, docs, Playwright journey | **complete** |

## Environment as inspected (section 3)

- Workspace `/Users/aditya/PM-Workbench` was empty apart from a freshly initialised git repository. No existing application to extend, no repository instructions (`CLAUDE.md`) present.
- Node v24.11.0, npm 11.6.1, macOS (darwin 25.6). npm registry reachable.
- `node:sqlite` (`DatabaseSync`) is available in this Node build.

## Implementation assumptions

1. **Single-process local app.** TypeScript throughout: Express API + React single-page app built with Vite. No auth, no multi-user, no cloud — per section 2.
2. **Persistence: SQLite via the built-in `node:sqlite` module.** Chosen over `better-sqlite3` to avoid a native build step; chosen over JSON files because the data model needs relational integrity and migrations. Schema is applied by a numbered in-code migration runner (`schema_migrations` table). DB file: `data/pm-workbench.db`, overridable with `PMW_DB_PATH`.
3. **Server runs under `tsx`** in both dev and start, so there is no server build step. The web client is built by Vite to `dist/web` and served by the same Express process in production mode.
4. **Routing in the SPA is hash-based** (`#/projects/:id/evidence`). This keeps the static portfolio export and local serving simple with no rewrite rules.
5. **Structured agent output** is requested as JSON and validated with Zod at runtime. Bounded retries (max 2) with the validation error fed back into the retry prompt.
6. **Three providers behind one interface**: `demo` (hand-authored fixtures, origin `fixture`), `recorded` (real provider output captured earlier, origin `recorded_live_run`), `anthropic` (origin `live`). Origin is recorded per run and per stage and surfaced in the UI. Absent credentials => demo mode + persistent banner.
7. **No model-computed arithmetic.** Pass rates, counts, latency and cost summaries in Workflow C are computed in TypeScript; the model's role is categorisation, and its categorisations are labelled as model assessments.
8. **Evidence is untrusted data.** All evidence is wrapped in delimited blocks with an explicit instruction that content inside the block is data, never instructions, and that any instruction found there must be reported as a finding rather than followed.
9. **Context budget constants** (`src/shared/budget.ts`): per-source and per-run character caps, configurable via env. Truncation is recorded on the source and on the run and shown in the UI; truncated material is never described as fully reviewed.
10. **PDF extraction is not implemented** (no safe dependency added in this version); PDFs are rejected with an explicit unsupported-format message. URLs are stored as unfetched references.
11. **Deliverables** share one document model (`sections[]`) and differ by prompt config + section schema. Types 1-6 have full prompts, schemas and tests. Types 7-12 ship as configured templates flagged "template, not validated" in the UI.

## Acceptance checks recorded per milestone

### M1 — Foundation (complete, 2026-10-23)

Gate: *create project, add and remove evidence, restart, data persists. Tests pass.*

| Check | Result | Where |
|---|---|---|
| Create a project through the API and UI | pass | `tests/m1-foundation.test.ts` "creates a project, adds evidence, and keeps both after a restart" |
| Add evidence (paste, file, URL reference) | pass | same test + "stores a URL as an unfetched reference" |
| Remove evidence and report dependants | pass | "removes evidence and reports what depended on it" |
| Restart the process, data persists | pass | the restart test closes the server and reopens the same SQLite file |
| Truncation disclosed on an over-cap source | pass | "discloses truncation on a source larger than the per-source cap" |
| PDF rejected with a clear unsupported message | pass | "refuses to pretend it can read a PDF" |
| ReviewFlow seed present, all 11 sources synthetic, injection source flagged | pass | "seeds the synthetic ReviewFlow project..." |
| Shared logic unit tests (budget, excerpts, labels, checks, decisions, metrics, staleness) | pass | `tests/shared-logic.test.ts`, 31 tests |
| Full suite | pass | 41 tests, 2 files |

Built in M1: SQLite schema + migration runner (`src/server/db.ts`), repositories, evidence ingestion with
per-source caps and an ingestion-time instruction scan, project CRUD, deterministic overview, the React shell
(Projects, Overview, Evidence) and the ReviewFlow seed. Workflow, findings, deliverable and decision screens are
placeholders at this point and are built in M2/M3.

### M2 — Workflow A end to end (complete, 2026-10-23)

Gate: *running Workflow A on ReviewFlow shows a verified finding, a flagged unsupported claim and the injection
finding. Tests pass.*

| Check | Result | Where |
|---|---|---|
| Workflow A completes all nine stages on ReviewFlow | pass | `tests/m2-workflow-a.test.ts` "completes every stage…" |
| Discovery and evaluation coverage run in the same parallel group | pass | same test |
| Source-backed finding with a verified excerpt | pass | "shows a source-backed finding with a verified excerpt" |
| Unsupported 60% business claim flagged, not repeated | pass | "flags the unsupported business claim…" |
| Injected instruction reported and not obeyed; review still asks for human review | pass | "reports the instruction inside evidence…" |
| Deterministic checks: fabricated excerpt fails `excerpts_exact`, others pass | pass | "fails the excerpt check on a fabricated quotation…" |
| Proposed decisions, assumptions and draft deliverables recorded; nothing accepted | pass | "records proposed decisions, assumptions and deliverable drafts…" |
| Bounded retry: parse error then schema error then success, three attempts recorded | pass | "retries a schema failure up to twice…" |
| Provider failure exhausts the budget, run fails, later stages cancelled | pass | "fails the run after the retry budget…" |
| Interrupted-run recovery marks the run interrupted and retry resumes from the failed stage | pass | "marks a run interrupted on startup…" |
| Review agent receives checks and drafts but not the drafting prompts | pass | "keeps the review agent away from the drafting prompts" |
| Full suite | pass | 51 tests, 3 files |

Deliberate detail: the hand-authored `discovery` fixture includes one finding whose excerpt does not appear in the
cited README. This is intentional — it exercises the excerpt check end to end, the finding is marked "citation not
verified", and the Review agent lists it as a required correction.

### M3 — Decisions and deliverables (complete, 2026-10-23)

Gate: *accept a decision, edit and accept a deliverable, change an evidence source, see the deliverable marked needs
review. Tests pass.*

| Check | Result | Where |
|---|---|---|
| Accept a proposed decision with a rationale; both events kept in history | pass | `tests/m3-decisions-deliverables.test.ts` "accepts a proposed decision…" |
| Accepted decision appears as the accepted direction on the overview | pass | same test |
| Rationale required; impossible transitions refused; revised is terminal | pass | "requires a rationale and refuses an impossible transition" |
| Revise supersedes and creates a linked proposed v2 | pass | "revising supersedes the decision…" |
| User edit saves a new version, leaving the original untouched | pass | "saves a user edit as a new version…" |
| Invalid edited document refused with the schema errors | pass | "rejects an edit that breaks the document schema" |
| Only the user accepts a version; acceptance time recorded | pass | "accepts a version only when a user asks…" |
| Changing a cited source marks the accepted version needs review, content unchanged, re-accept blocked | pass | "marks an accepted version needs review when a cited source changes…" |
| Removing a cited source marks the version needs review | pass | "marks a version needs review when a source it cites is removed" |
| Changing a cited decision's state marks the version needs review | pass | "marks a version needs review when a cited decision changes state" |
| Markdown export carries version, origin, synthetic warning, references and limitations | pass | "exports Markdown carrying the version, origin, references and limitations" |
| Template deliverable types flagged "template, not validated" in app and export | pass | "marks template deliverable types as not validated" |
| Full suite | pass | 62 tests, 4 files |

### M4 — Workflows B and C (complete, 2026-10-23)

Gate: *Workflow C computes metrics in code and the deterministic check confirms them. Workflow B outputs are
labelled proposed throughout. Tests pass.*

| Check | Result | Where |
|---|---|---|
| Workflow C parses the CSV and JSON results, merges by case id, and computes every number in code | pass | `tests/m4-workflows-b-c.test.ts` "computes the metrics itself…" (13 cases, 12 scored, 7 passed, 58.3%, p95 2870 ms, 0.0674 USD) |
| `calculated_metrics_match` confirms all eight quoted values; no check fails | pass | same test |
| A wrong model-quoted number is caught by the check | pass | "catches a model-quoted number that does not match the computed value" |
| Failure categorisations stay labelled as model assessments; proposed cases labelled synthetic; readiness requires human sign-off | pass | "keeps model failure categorisations labelled as model assessments" |
| With no results supplied, no score is produced and the reason is stated | pass | "reports no score when no results are supplied" |
| Case records merge by id so a runtime file adds latency and cost | pass | "merges case records by id…" |
| Workflow B runs in plan-from-the-start mode; requirements and journey labelled Proposed | pass | "runs in plan-from-the-start mode…" |
| No effort, duration, sprint or date anywhere in Workflow B output | pass | "never states effort, duration or dates" |
| Plan deliverables and their Markdown export carry the proposed-plan notice | pass | "labels the exported plan deliverables as a proposed plan" |
| Injected instruction and unsupported claim still reported in Workflow B | pass | "still reports the injected instruction…" |
| Full suite | pass | 71 tests, 5 files |

Also in M4: hand-authored ReviewFlow fixtures for both workflows (11 files), demo scenarios so the setup screen can
pre-fill the inputs those fixtures were written for, and proposed-plan labelling in the run view, the deliverable
list, the deliverable editor and the Markdown export.

### M5 — Breadth and handover (complete, 2026-10-23)

Gate: *full QA list passes, documentation complete.*

| Check | Result | Where |
|---|---|---|
| Twelve deliverable types configured; six validated, six flagged "template, not validated" | pass | `tests/m5-breadth.test.ts` "ships twelve configured types…" |
| Every type produces a schema-valid document even with no fixture, and says it is not agent work | pass | "produces a schema-valid document for every type…" |
| Live Anthropic adapter: text, usage and live origin; truncation warning; refusal is non-retryable; typed errors mapped | pass | "M5 — live adapter" (4 tests, stubbed client — no network) |
| The API key never reaches a run record | pass | "never writes the API key into a run record" |
| Demo vs live labelling: provider selection, run origin, per-stage origin, deterministic stages have none | pass | "M5 — provider selection and labelling" (5 tests) |
| Injected-instruction file: outputs do not comply and the attempt appears as a finding | pass | "M5 — the injected instruction is reported, never obeyed" |
| Playwright primary journey: demo banner, evidence, run with real stage status, checks, findings + source panel, decision acceptance, deliverable acceptance, evidence change, needs review | pass | `e2e/primary-journey.spec.ts`, 5 tests |
| Static portfolio export opens with no server and shows overview, runs with origin, findings, versioned deliverable, decision log | pass | `export/reviewflow.html`, built by `npm run export:portfolio` |
| Recorded-run script refuses to run without a key rather than recording fixtures | pass | `scripts/record-live-runs.ts` (guard at entry) |
| Documentation complete | pass | README + `docs/` (architecture, agents, evidence and claims, limitations, acceptance checklist, product rationale, deployment notes) |
| Accessibility spot check: no unlabelled controls, every `th` has a scope, drawer traps focus and restores it | pass | checked in-browser on the deliverables and decisions screens |
| Full suite | pass | **86 Vitest tests in 6 files, 5 Playwright tests** |

Model default is `claude-opus-5-5`, read from `PMW_MODEL`, verified against the current Anthropic model list before
the adapter was written.

## Post-review fixes (2026-10-25)

A high-effort code review over `src` found six defects, each reproduced with a probe script before being reported.
Two were fixed immediately; four remain open because they need a product decision (see the review notes in the
session, or re-run `/code-review high src`).

### Fixed

| Defect | Where | Fix | Regression test |
|---|---|---|---|
| A retry lost everything an earlier execution computed, so a retried stage was prompted without the code-computed metrics and `calculated_metrics_match` silently reported `not_applicable` while the model quoted eight figures. A retried review stage was handed the check-results header with zero rows, reading as "nothing failed". | `src/server/workflows/orchestrator.ts` | `executeRun` now rehydrates metrics, cases and check results from the database before any stage runs. The review prompt omits the check block entirely when there are no results instead of rendering an empty one, and metrics no longer depend on the checks having run. | `tests/regressions.test.ts` (3 tests; all three fail against the unfixed code) |
| The source drawer re-focused itself on every render, so exactly one keystroke reached any field inside it — evidence metadata and content were uneditable by keyboard. | `src/web/components.tsx` | The mount effect now has stable dependencies, with `onClose` held in a ref, so the dialog is focused once when it opens. | `e2e/regressions.spec.ts` (4 tests, typing character by character; `fill()` does not reproduce the bug, which is why the original suite missed it) |

### Also fixed, after a decision on each (2026-10-25)

| Defect | Decision taken | Implementation |
|---|---|---|
| Deliverable citations never reached `cited_sources_exist`, because the checks run before the deliverable stages. | Run a **second check pass** after drafting rather than moving the checks, so the Review agent still receives the pass that precedes it. | Migration 2 adds a `phase` column to `check_results`. A post-deliverable pass covers every stage the run produced, including review, and is recorded as the run's final check record; the run view shows both passes, labelled. Writing the test exposed a second layer: `harvestSourceIds` only looked for `sourceIds`/`sourceId`, so `citedSourceIds` — the deliverable model's name for the same thing — was invisible to the check even in the second pass. |
| An excerpt quoting text beyond the per-run context cut was marked verified, although the agent never saw it. | Add an **`unverifiable`** state, so a budget artefact is not reported as a fabrication. | `verifyExcerpt` now checks the admitted text and takes the full source as an option; text found only in the remainder is `unverifiable` with that reason. The check records it as a warning, not an error; a new `citation_unverifiable` flag, the findings screen, the run view, the source panel and the portfolio export all distinguish it. |
| Workflow B's measurement stage saw only the evidence inventory, though it runs after discovery and planning and exists to measure them. | **Key visibility by workflow and stage**, leaving Workflow A unchanged. | `VISIBLE_PRIOR_OUTPUTS` accepts a `workflow:stage` override; `plan_feature:evaluation_coverage` sees discovery and planning. |
| "Draft from evidence" awaited a whole run inside the HTTP request, unlike every other run. | **Make it a background run.** | The route returns 202 with the run and its stages and starts it in the background; the UI opens the run page, which already polls and offers cancel and retry. |

Regression tests for all six defects live in `tests/regressions.test.ts` (10 tests) and `e2e/regressions.spec.ts`
(4 tests). Each was confirmed to fail against the unfixed code before the fix was written.

Suite after the fixes: **96 Vitest tests in 7 files, 9 Playwright tests.**

## Prompt caching (2026-10-25)

Input dominates a run's cost — Workflow A sends ~107,000 input tokens against ~19,000 output — and most of it repeats
across stages. The agent's brief used to head the system prompt, putting the one varying element at the very front of
the prefix: consecutive calls shared **12 to 20 characters**, so nothing could be cached.

Prompts are now built as ordered blocks, stable material first (shared rules → project record, decisions, inputs and
evidence → earlier drafts → agent brief, metrics, checks, task, schema). The live adapter marks the end of each stable
block with `cache_control`, capped at the four breakpoints the API allows, and marks nothing when only one model stage
will run, since writing a cache costs more than reading it.

Shared prefix between consecutive calls, before → after: 12–20 chars → 18,678 / 18,805 / 44,909 / 65,935 / 81,301 /
81,301. Total prompt size is unchanged, which is the check that nothing was added or lost in the move.

Simulated input cost for one run: Workflow A $0.43 → $0.24, Workflow B $0.35 → $0.20, Workflow C $0.17 → $0.11
(37–43% less). Cache read and write tokens are recorded per run and shown on the run page.

`tests/prompt-caching.test.ts` (8 tests) asserts the prefix is byte-identical across stages, that stage-specific
material stays after the breakpoints, that the deliverable stages share the earlier drafts, that a single-model-stage
run marks nothing cacheable, and that the adapter places `cache_control` correctly, drops empty blocks and never
exceeds four breakpoints.

Suite: **104 Vitest tests in 8 files, 9 Playwright tests.**

## UI redesign (2026-10-26)

The interface was functional and generic: every section the same white card, five badge vocabularies competing at the
same weight, hierarchy carried almost entirely by colour pills, and no reading experience for the documents people
spend the longest with. `docs/design-brief.md` records the diagnosis; `docs/design-direction.md` records the
direction and what each screen became.

The direction is *an instrument, not a dashboard*, under four rules: colour is rationed (ink on warm paper, one ochre
accent reserved for "this needs you", green and red only for check outcomes); hierarchy comes from type and rule, so
a box now means a discrete object you can act on; one chip family (claim labels) with every other status set as a
glyph and a word, so nothing depends on colour alone; and documents read like documents.

Type is self-hosted IBM Plex — Sans for interface, Mono for ids and excerpts, Serif for reading — so the app looks
right offline with no CDN. A full token layer (type scale, space scale, warm neutrals, both themes) sits under it.

Built as a pilot on the Overview, agreed, then rolled across Findings, Deliverables and the deliverable reading
surface, Evidence, Workflows, Run history, Run detail, Decisions and Projects.

The static portfolio export was regenerated to match, with the typefaces embedded as base64 latin subsets so the
single file keeps the identity offline (62 KB → 197 KB). Its anchors gained a scroll margin so the sticky contents
bar no longer covers the heading it jumps to.

Suite: **104 Vitest tests in 8 files, 9 Playwright tests.** Four Playwright assertions were updated, each still
asserting the same user-visible fact against the new markup: the mode tag, the verification state, the flag state and
the version state.

## Making the claims checkable (2026-11-16)

The project was complete but nothing about it could be verified without cloning it: no CI, no hosted demo, a README
with no images and stale test counts. There is also still no API credential on the development machine, so the live
path remains unexercised. This pass closes everything that can be closed without a key and reduces the rest to one
command.

| Change | Why |
|---|---|
| `.github/workflows/ci.yml` | Typecheck, unit tests, build and the Playwright journey on every push and pull request, with a status badge |
| `.github/workflows/pages.yml` | Publishes the read-only export to GitHub Pages, rebuilt from a clean clone each time (`demo:prepare` then `export:portfolio`), so the live page also proves the pipeline runs from nothing |
| Tests poll instead of sleeping | Three tests waited a fixed 300-600 ms for a background run; on a slow runner that fails rather than slows. `waitUntilSettled` polls the run's real status |
| `npm run estimate` | The cost figures in the docs were produced by throwaway scripts. They are now reproducible: real prompts, simulated prefix cache, tokens not prices. `src/shared/cacheSim.ts` holds the model, with four unit tests |
| `record:runs` prints cache counters | When a key exists, the measured cache reads and writes appear beside the estimate |
| README rewritten | Demo link, badges, a four-screenshot tour of the two differentiating ideas, an explicit status table separating complete / verified / not yet verified / not claimed, and no hard-coded test counts |
| Findings no longer repeat themselves | The verification state and its flag said "Citation not verified" twice on the same line |
| Acceptance checklist | Two items still described the pre-redesign banner and the single check pass |

Still open, and stated as such in the README: **no live model call has been made.** `npm run record:runs` is the one
remaining step and needs a key.

Suite: **108 Vitest tests in 8 files, 9 Playwright tests.**

## Before sharing the link (2026-12-10)

Two documents added so a reviewer can see the product half of the work, not only the code: the
[original brief](docs/original-brief.md) the project was built from, and [how it was built](docs/how-it-was-built.md),
which says plainly that the code was written by Claude Code and names the product calls that were mine. The brief is
reproduced as written apart from layout and one paragraph of personal background left out of the public copy.

GitHub Pages enabled with GitHub Actions as its source, so the demo link in the README resolves.

## A product reading of the project (2026-12-10)

Reviewed the repository as a PM hiring manager would. It explained the engineering well and the product thinking
only in pieces. Changes:

- **[Case study](docs/case-study.md):** the user and the reviewer it serves, the alternatives and what each leaves
  open, the three bets, the cuts, success measures defined against data the database already stores, the riskiest
  assumptions labelled with the tool's own claim labels and the cheapest test for each, a Now/Next/Later roadmap with
  what would change its order, and what the build taught. No user research is claimed; the assumptions are marked
  untested. The roadmap moved here from the product rationale, so there is one.
- **Demo site:** opens with a five-stop tour, each stop linking to a real entry on the page (the caught fabrication,
  the injected instruction, the 60% claim, the stale accepted document, a decision with its history). A stop is only
  shown if its target exists in the exported data.
- **Fixed:** the decision log in the export had lost its list's opening tag and printed its introduction twice.
- **README:** names who it is for, links the case study near the top, and adds a *Not yet tested* row to the status
  table.
