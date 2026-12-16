# PM Workbench

[![CI](https://github.com/singhaditya261996-boop/PM-Workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/singhaditya261996-boop/PM-Workbench/actions/workflows/ci.yml)
[![Demo site](https://github.com/singhaditya261996-boop/PM-Workbench/actions/workflows/pages.yml/badge.svg)](https://singhaditya261996-boop.github.io/PM-Workbench/)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-informational)](LICENSE)

PM Workbench is a local app for product work where claims need evidence behind them. Four AI agents, each with limited permissions, do the drafting.

**[See the read-only demo](https://singhaditya261996-boop.github.io/PM-Workbench/).** There is nothing to install, and it opens on
five things to look at in about two minutes. It is rebuilt from a clean copy of the code on every push, so it also
shows the whole pipeline runs from scratch.

**[Read the case study](docs/case-study.md)** for the product side: who it is for, the bets behind it, what I cut,
how I would measure it and what still needs testing.

![The project overview: a readout of evidence and findings, and the one accented block listing what needs a human decision](docs/screenshots/tour/overview.jpg)

You give it what you have on a project, such as a README, notes, source files or a results file. It gives you
findings you can trace to a quote, documents that are versioned and flagged when their evidence changes, and
decisions that only a person can accept.

It is for a product manager who drafts with AI and still has to stand behind what the draft says, and for anyone
reviewing that work who needs to see which parts are backed by evidence.

AI tools can write product documents easily, but the documents are hard to trust. They often read well while being
confidently wrong in places nobody checks. PM Workbench adds two things that a chat window with a good prompt
doesn't have.

## What it does differently

### 1. Checks that run in code, before anyone reads the output

Every quote an agent produces is checked character by character against the source it cites. In the example below,
an agent claimed that batch upload was supported, labelled it *Observed* and quoted the README. The quote isn't in
the README, which says the opposite. The claim is marked *citation not verified* and passed to the Review agent to
correct.

![A finding marked citation not verified, with the cited README open beside it showing that batch processing is not implemented](docs/screenshots/tour/caught-fabrication.jpg)

Numbers are treated the same way. In the evaluation workflow, pass rates, counts and latency are calculated in
TypeScript from the results you supply. The model has to list any number it quotes, and each one is compared with
the calculated value. The checks run before the Review agent, which receives the results as facts, and again after
the documents have been produced.

![The run view: two labelled passes of deterministic checks, and metrics computed in code](docs/screenshots/tour/checks-and-metrics.jpg)

### 2. A human decision layer

Agents can only *propose*. A person moves each decision from `proposed` to `accepted`, `rejected`, `deferred` or
`revised` and writes down why. The full history is kept.

![The decision log, with one decision's history showing the agent's proposal and the human acceptance with its rationale](docs/screenshots/tour/decision-log.jpg)

Documents are versioned, and each version records which evidence and decisions it relied on. If a cited source
changes or is removed, or a cited decision changes state, the affected versions are marked *needs review* and name
what changed. An accepted version is flagged, never rewritten.

![An accepted deliverable flagged needs review because a cited source changed, set in a serif reading column with versions and references in the margin](docs/screenshots/tour/stale-deliverable.jpg)

## Where it stands

| | |
|---|---|
| **Complete** | All three workflows, the decision layer, stale-document detection and export to Markdown or a static page. There are twelve document types: six built in depth and six marked *template, not validated* |
| **Verified** | Unit and end-to-end tests run on every push (see the CI badge above). Each defect found in code review has a regression test that was confirmed to fail before the fix |
| **Not yet verified** | **No live model call has been made.** The Anthropic adapter is built and tested against a stub. The demo replays fixtures I wrote by hand, and they are labelled as fixtures wherever they appear |
| **Not yet tested** | Whether other PMs have this problem. The [riskiest assumptions](docs/case-study.md#riskiest-assumptions-and-how-i-would-test-them) are listed with the cheapest way to test each |
| **Not claimed** | Users, adoption, time saved or any other outcome. The demo project, ReviewFlow, is entirely made up |

Once there is an API key, `npm run record:runs` runs each workflow live, saves the replies to replace the fixtures in
demo mode and prints the cache figures the provider reports. `npm run estimate` shows what would be sent, with no key
and no cost.

## How this was built

I wrote [the brief](docs/original-brief.md) before there was any code, covering scope, what was out of scope and an
acceptance check for each milestone. Claude Code wrote the code. I made the product decisions, such as how to fix
each code-review finding, where to take the design after a one-screen trial and what to publish.
[How it was built](docs/how-it-was-built.md) sets out who did what.

## Quick start

```bash
npm install
npm run seed          # loads the synthetic ReviewFlow demo project
npm run dev           # API on :5174, app on http://localhost:5173
```

This starts in **demo mode**. With no API key, each agent step replays a recorded live run if there is one, or a
hand-written fixture if not. Every run and step is labelled to show which.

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

- [Case study](docs/case-study.md): the user, alternatives, bets, cuts, success measures, assumptions and roadmap
- [How it was built](docs/how-it-was-built.md): the brief, the coding agent and the decisions that were mine
- [The original brief](docs/original-brief.md): the specification, written before any code
- [Architecture](docs/architecture.md): how a run works, what is stored, prompt caching and the reasons for the design
- [Agents and permissions](docs/agents.md): what each of the four agents can and can't do
- [Evidence and claim conventions](docs/evidence-and-claims.md): claim labels, quote checking, the context budget and untrusted evidence
- [Known limitations](docs/limitations.md): what this version doesn't do and can't tell you
- [Manual acceptance checklist](docs/acceptance-checklist.md): how to check a build by hand
- [Product rationale](docs/product-rationale.md): why this scope, and what I left out
- [Design direction](docs/design-direction.md): the thinking behind the interface
- [Deploying this for more than one person](docs/deployment-notes.md): what a public, multi-user version would need
- [PROGRESS.md](PROGRESS.md): milestone checks, code-review findings and what I decided on each

## What this version does not do

There is no login, multi-user support or cloud hosting. It never writes to a product repository, sends messages,
creates tickets, publishes, fetches URLs or runs uploaded code. Only you can change a decision or accept a document.

## Licence

MIT, see [LICENSE](LICENSE). The bundled IBM Plex typefaces are licensed separately under the
[SIL Open Font License](https://github.com/IBM/plex/blob/master/LICENSE.txt).
