# PM Workbench

[![CI](https://github.com/singhaditya261996-boop/PM-Workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/singhaditya261996-boop/PM-Workbench/actions/workflows/ci.yml)
[![Demo site](https://github.com/singhaditya261996-boop/PM-Workbench/actions/workflows/pages.yml/badge.svg)](https://singhaditya261996-boop.github.io/PM-Workbench/)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-informational)](LICENSE)

A local workbench for evidence-backed product management work, driven by four constrained AI agents.

**[See the read-only demo](https://singhaditya261996-boop.github.io/PM-Workbench/)** — no install, and it opens with
five things to look at in two minutes. It is rebuilt from a clean clone on every push, so it also proves the whole
pipeline runs from nothing.

**[Read the case study](docs/case-study.md)** — three minutes on the product side: who it is for, what it bets on,
what was cut, how I would measure it, and the assumptions it still has to test.

![The project overview: a readout of evidence and findings, and the one accented block listing what needs a human decision](docs/screenshots/tour/overview.jpg)

PM Workbench takes what you actually have about a project — a README, some notes, a few source files, a results file —
and turns it into labelled, source-backed product work: findings you can trace to a quotation, deliverables that are
versioned and go stale when their evidence changes, and decisions that only a human can accept.

It is for a product manager who uses AI to draft and is still accountable for what the draft says — and for whoever
reviews that PM's work and needs to see what is backed by evidence and what is not.

Tools that generate PM documents are easy to build and hard to trust. The failure is never that the output is badly
written; it is that the output is confidently wrong in ways nobody notices. So this tool is built around two things a
chat window with a good prompt does not have.

## What it does differently

### 1. Checks that run in code, before anyone reads the output

Every quotation an agent produces is verified character-for-character against the source it cites. Below, an agent
claimed — labelled *Observed* — that batch upload is supported, and quoted the README. The check found the quotation
is not in the README, which says the opposite. The claim is marked *citation not verified* and handed to the Review
agent as a fact to correct.

![A finding marked citation not verified, with the cited README open beside it showing that batch processing is not implemented](docs/screenshots/tour/caught-fabrication.jpg)

The same applies to numbers. In the evaluation workflow every pass rate, count and latency figure is computed in
TypeScript from the supplied results; the model must list any number it quotes, and a check compares each one against
the computed value. Checks run twice: once before the Review agent, which is given the results as facts, and again
once the deliverables exist.

![The run view: two labelled passes of deterministic checks, and metrics computed in code](docs/screenshots/tour/checks-and-metrics.jpg)

### 2. A human decision layer

Agents may only *propose*. A decision moves `proposed → accepted | rejected | deferred | revised` by a person, with a
written rationale, and the full history is kept.

![The decision log, with one decision's history showing the agent's proposal and the human acceptance with its rationale](docs/screenshots/tour/decision-log.jpg)

Deliverables are versioned, and each version records a fingerprint of the evidence and decisions it relied on. When a
cited source changes or is removed, or a cited decision moves state, the affected versions are marked *needs review*
with the dependency named. An accepted version is flagged — never rewritten.

![An accepted deliverable flagged needs review because a cited source changed, set in a serif reading column with versions and references in the margin](docs/screenshots/tour/stale-deliverable.jpg)

## Status, stated plainly

| | |
|---|---|
| **Complete** | All three workflows, twelve deliverable types (six implemented in depth, six marked *template, not validated*), the decision layer, staleness detection, Markdown and static export |
| **Verified** | Unit and end-to-end suites run on every push — see the CI badge above. Regression tests exist for every defect a code review found, each confirmed to fail against the unfixed code |
| **Not yet verified** | **No live model call has been made.** The Anthropic adapter is implemented and tested against a stub. The demo replays hand-authored fixtures, labelled as fixtures everywhere they appear |
| **Not yet tested** | Whether other PMs share the problem. The [riskiest assumptions](docs/case-study.md#riskiest-assumptions-and-how-i-would-test-them) are written down with the cheapest test for each |
| **Not claimed** | Users, adoption, time saved or any outcome. The bundled demo project, ReviewFlow, is entirely synthetic |

The last unverified step is one command once a key exists: `npm run record:runs` runs each workflow live, stores the
replies as recorded runs that replace the fixtures in demo mode, and prints the cache counters the provider reports.
`npm run estimate` shows what that will send, without a key and without spending anything.

## How this was built

Built with Claude Code from [a brief I wrote](docs/original-brief.md) before any code existed: the scope, the
non-goals, and an acceptance gate for each milestone. The agent wrote the code against it; I made the product calls —
how each code-review finding should be fixed, the design direction after a one-screen pilot, what to publish.
[The full account](docs/how-it-was-built.md) says who did what.

## Quick start

```bash
npm install
npm run seed          # loads the synthetic ReviewFlow demo project
npm run dev           # API on :5174, app on http://localhost:5173
```

That runs in **demo mode**: with no API key, agent stages replay a recorded live run where one exists, otherwise a
hand-authored fixture, and every run and stage is labelled with that origin.

To run live:

```bash
cp .env.example .env   # set ANTHROPIC_API_KEY, optionally PMW_MODEL
npm run dev
```

| Command | What it does |
|---|---|
| `npm run build` | Builds the web client to `dist/web` |
| `npm start` | Serves the API and the built client on `:5174` |
| `npm test` | Unit and API tests (Vitest) |
| `npm run test:e2e` | The primary journey and UI regressions (Playwright) |
| `npm run typecheck` | `tsc --noEmit` across app, scripts and tests |
| `npm run estimate` | Token estimate for a live run of each workflow, with the prompt cache simulated. No key needed |
| `npm run record:runs` | With a key, runs the three workflows once and saves each stage's reply as a recorded live run |
| `npm run demo:prepare -- --fresh` | Builds the full demo state: runs every workflow, accepts a decision, edits and accepts a deliverable, then changes evidence so a version goes stale |
| `npm run export:portfolio` | Writes `export/reviewflow.html`, a self-contained read-only page |

Requires Node 22.5 or later (it uses the built-in `node:sqlite`). No native build step, no database server.

## The three workflows

| Workflow | What it is for | What it produces |
|---|---|---|
| **A — Audit current project** | Work out what is actually known: implemented versus proposed, what the evidence supports, where the gaps are | Findings with verified excerpts, an evaluation-coverage assessment, a planning recommendation, check results, review findings, proposed decisions, draft deliverables |
| **B — Plan next feature** | Turn a feature idea into a proposed plan | Problem framing, options with trade-offs, recommended scope, user journey, PRD, MVP backlog, measurement plan. Everything is labelled as proposed, everywhere it appears |
| **C — Evaluate AI quality** | Decide whether an AI behaviour is evaluated well enough to trust | Pass rates, counts and latency/cost summaries **computed in code**, coverage assessment, scoring rubric, failure categories labelled as model assessments, synthetic proposed cases, release criteria requiring human sign-off |

## Documentation

- [Case study](docs/case-study.md) — the product decisions: user, alternatives, bets, cuts, success measures, assumptions, roadmap
- [How it was built](docs/how-it-was-built.md) — who did what: the brief, the agent, and the calls that were mine
- [The original brief](docs/original-brief.md) — the specification it was built from, written before any code
- [Architecture](docs/architecture.md) — how a run works, what is stored, prompt caching, why it is built this way
- [Agents and permissions](docs/agents.md) — the four agents, what each may and may not do
- [Evidence and claim conventions](docs/evidence-and-claims.md) — claim labels, excerpt verification, the context budget, untrusted evidence
- [Known limitations](docs/limitations.md) — what this version does not do, and what it cannot tell you
- [Manual acceptance checklist](docs/acceptance-checklist.md) — the walkthrough to verify a build by hand
- [Product rationale](docs/product-rationale.md) — why this scope, and what was deliberately left out
- [Design direction](docs/design-direction.md) — the interface: an instrument, not a dashboard
- [Deploying this for more than one person](docs/deployment-notes.md) — what public multi-user deployment would require
- [PROGRESS.md](PROGRESS.md) — the build record: every milestone's acceptance checks, the code review findings and the decision taken on each

## What this version does not do

No authentication, no multi-user support, no cloud. It never writes to a product repository, sends a message, creates
a ticket, publishes anything, fetches a URL, or executes uploaded code or evaluation cases. Agents cannot change a
decision state or accept a deliverable version — only you can.

## Licence

MIT — see [LICENSE](LICENSE). The bundled IBM Plex typefaces are licensed separately under the
[SIL Open Font License](https://github.com/IBM/plex/blob/master/LICENSE.txt).
