# PM Workbench

A local workbench for evidence-backed product management work, driven by four constrained AI agents.

PM Workbench takes what you actually have about a project — a README, some notes, a few source files, a results file —
and turns it into labelled, source-backed product work: findings you can trace to a quotation, deliverables that are
versioned and go stale when their evidence changes, and decisions that only a human can accept.

Two things make it different from a chat window with a good prompt:

1. **A human decision layer.** Agents may only propose. Every decision moves `proposed → accepted | rejected |
   deferred | revised` by a person, with a rationale, and the full history is kept. Deliverables are versioned; when a
   cited source changes or a cited decision moves state, affected versions are marked *needs review* with the
   dependency named. An accepted version is never rewritten automatically.
2. **Checks that run in code, before the review agent.** Every cited source id must exist in the run's snapshot; every
   excerpt must be an exact substring of the source it cites; Observed findings must cite a source; and in the
   evaluation workflow, every number the model quotes is compared against the value computed in TypeScript. The
   results of those checks are handed to the Review agent as facts.

> The bundled demo project, **ReviewFlow**, is entirely synthetic. It exists to exercise the machinery. Nothing in it
> describes a real product, real users or real results, and no claim about adoption, time saved or commercial outcome
> is made anywhere in this application.

## Quick start

```bash
npm install
npm run seed          # loads the synthetic ReviewFlow demo project
npm run dev           # API on :5174, app on http://localhost:5173
```

That runs in **demo mode**: with no API key configured, agent stages replay a recorded live run where one exists,
otherwise a hand-authored fixture, and every run and stage is labelled with that origin. Fixture output is never
presented as agent work.

To run live:

```bash
cp .env.example .env   # set ANTHROPIC_API_KEY, optionally PMW_MODEL
npm run dev
```

Other commands:

| Command | What it does |
|---|---|
| `npm run build` | Builds the web client to `dist/web` |
| `npm start` | Serves the API and the built client on `:5174` |
| `npm test` | Vitest suite (86 tests) |
| `npm run test:e2e` | Playwright primary journey (5 tests) |
| `npm run typecheck` | `tsc --noEmit` across app, scripts and tests |
| `npm run demo:prepare -- --fresh` | Builds the full demo state: runs every workflow, accepts a decision, edits and accepts a deliverable, then changes evidence so a version goes stale |
| `npm run export:portfolio` | Writes `export/reviewflow.html`, a self-contained read-only page |
| `npm run record:runs` | With a key configured, runs the three workflows once and saves each stage's reply as a recorded live run |

Requires Node 22.5+ (it uses the built-in `node:sqlite`). No native build step, no database server.

## The three workflows

| Workflow | What it is for | What it produces |
|---|---|---|
| **A — Audit current project** | Work out what is actually known: implemented versus proposed, what the evidence supports, where the gaps are | Findings with verified excerpts, an evaluation-coverage assessment, a planning recommendation, deterministic check results, review findings, proposed decisions, draft deliverables |
| **B — Plan next feature** | Turn a feature idea into a proposed plan | Problem framing, options with trade-offs, recommended scope, user journey, PRD, MVP backlog, measurement plan. Everything is labelled as proposed, everywhere it appears |
| **C — Evaluate AI quality** | Decide whether an AI behaviour is evaluated well enough to trust | Pass rates, counts and latency/cost summaries **computed in code**, coverage assessment, scoring rubric, failure categories labelled as model assessments, synthetic proposed cases, release criteria requiring human sign-off |

## Documentation

- [Architecture](docs/architecture.md) — how a run works, what is stored, why it is built this way
- [Agents and permissions](docs/agents.md) — the four agents, what each may and may not do
- [Evidence and claim conventions](docs/evidence-and-claims.md) — claim labels, excerpt verification, the context budget, untrusted evidence
- [Known limitations](docs/limitations.md) — what this version does not do, and what it cannot tell you
- [Manual acceptance checklist](docs/acceptance-checklist.md) — the walkthrough to verify a build by hand
- [Product rationale](docs/product-rationale.md) — why this scope, and what was deliberately left out
- [Deploying this for more than one person](docs/deployment-notes.md) — what public multi-user deployment would require
- [PROGRESS.md](PROGRESS.md) — milestone-by-milestone build record with the acceptance checks that passed

## What this version does not do

No authentication, no multi-user support, no cloud. It never writes to a product repository, sends a message, creates
a ticket, publishes anything, fetches a URL, or executes uploaded code or evaluation cases. Agents cannot change a
decision state or accept a deliverable version — only you can.

## Licence

MIT — see [LICENSE](LICENSE). The bundled IBM Plex typefaces are licensed separately under the
[SIL Open Font License](https://github.com/IBM/plex/blob/master/LICENSE.txt).
