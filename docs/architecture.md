# Architecture

## Shape

One local Node process. TypeScript throughout.

```
src/shared/     Domain types, Zod schemas, claim labels, context budget, excerpt verification,
                deterministic checks, decision state machine, staleness detection, metric
                computation, Markdown export, deliverable catalogue. No Node built-ins, so the
                browser and the server run exactly the same rules.
src/server/     Express API, SQLite persistence, run orchestrator, agent prompts, providers, seed.
src/web/        React single-page app (Vite), hash-routed.
fixtures/       Hand-authored demo output and recorded live runs.
scripts/        seed, demo:prepare, record:runs, export:portfolio, dev, e2e server.
tests/ e2e/     Vitest and Playwright.
```

**Persistence is SQLite through the built-in `node:sqlite`.** That avoids a native build step (no `better-sqlite3`
compile) while keeping relational integrity and real migrations. Migrations are a numbered, append-only list in
`src/server/db.ts`, recorded in `schema_migrations`, so an existing database upgrades in place.

**The server runs under `tsx`** in both dev and start, so there is no server build step; only the web client is built.

## Data model

| Entity | Purpose |
|---|---|
| `projects` | The shared project record: stage, target user, buyer, problem, capabilities, constraints |
| `evidence_sources` | Stored content with a SHA-256 content hash, processing status, truncation record, synthetic flag, user metadata and an ingestion-time instruction scan |
| `snapshots` | Immutable record of exactly what a run was given: project fields, source ids **with their hashes**, accepted decision ids |
| `runs` / `stages` | Workflow, mode, snapshot, versions, provider, model, output origin, status, usage, inputs, budget notes; per stage: agent, status, timings, every attempt with its outcome, validated output, origin |
| `findings` | Claim, label, sources, excerpt, excerpt verification result, reasoning, limitations, recommendation, flags |
| `assumptions` | Assumptions and open questions with priority and status |
| `decisions` / `decision_events` | State, version, parent, and every transition with actor and rationale |
| `deliverables` / `deliverable_versions` | One document model; each version stores its snapshot, cited sources and decisions, and a **dependency fingerprint** (hashes and decision states as they were) |
| `check_results` / `run_metrics` | Deterministic check outcomes and the metrics computed in code |

## How a run works

1. **Snapshot.** The selected sources are pinned with their content hashes, along with the project fields and the
   accepted decision ids. A run can always say exactly what it was given.
2. **Context budget.** Per-source and per-run character caps are applied in order. What was cut is recorded on the
   source and on the run, and shown in the UI. Nothing silently disappears.
3. **Stages** run in order, in parallel only where they are genuinely independent (in Workflow A, discovery and
   evaluation coverage share a parallel group; everything else is sequential).
4. **Model stages** build a prompt from the shared rules, the project record, the accepted decisions, the run inputs,
   the delimited evidence blocks and the permitted earlier stage outputs. The JSON Schema in the prompt is generated
   from the same Zod schema that validates the reply, so prompt and validator cannot drift.
5. **Validation and bounded retries.** A reply is parsed and validated; a parse or schema failure is recorded as an
   attempt and retried with the specific errors fed back, at most twice. Every attempt is persisted with its outcome.
6. **Findings** are extracted and each excerpt is checked in code against the stored source content. Failures are
   flagged `citation not verified` on the finding itself.
7. **Deterministic checks** run (see below) and are saved.
8. **Review** runs last, receiving only the evidence, the shared record, the draft outputs and the check results —
   never the drafting agents' prompts.
9. **Deliverable stages** draft documents, each saved as version 1 in `draft` state with its dependency fingerprint.

Cancellation is checked between stages. A failed stage fails the run and the remaining stages are marked cancelled;
`retry` re-runs only what did not complete, with a fresh attempt budget, keeping the outputs that did.

On startup, any run still marked `running` or `queued` is marked `interrupted` with its stages cancelled, because a
process that stopped mid-run cannot resume in place.

## Deterministic checks

Run in code, before the Review agent, and passed to it as facts:

1. Every cited source id exists in the run's snapshot.
2. Every excerpt is an exact substring of the cited source after whitespace normalisation (with a second pass that
   folds typographic quotes and dashes, reported when it applies). A failure marks the finding *citation not verified*.
3. Required fields are present for each output schema.
4. Findings labelled Observed cite at least one source (and a warning when they quote no excerpt).
5. Metrics quoted by the model match the values computed in code.

They run **twice**. The first pass is what the Review agent is given. A second pass runs once the deliverables have
been drafted, because a deliverable's citations do not exist during the first pass; it covers every stage the run
produced and is recorded as the run's final check record. The Review agent is not re-run on it, and the run view shows
both passes separately so it is clear what the review actually saw.

An excerpt is verified against **the text the agent was shown**, not the whole stored source. A quotation that is in
the source but beyond the portion the per-run context budget admitted is recorded as `unverifiable` — a warning, not a
failure — which keeps a budget artefact from being reported as a fabrication.

## Providers and output origin

One interface, three implementations:

| Provider | Origin recorded | When |
|---|---|---|
| `anthropic` | `live` | An API key is configured |
| `demo` → recorded file | `recorded_live_run` | A real reply captured earlier by `npm run record:runs` |
| `demo` → fixture or composed sample | `fixture` | Hand-authored demo output, or a deterministic sample that states it is not agent work |

The origin is stored on the run and on each stage and shown wherever output appears, including the Markdown export and
the static portfolio page. Demo mode shows a persistent banner.

## Prompt caching

Input dominates the cost of a run: Workflow A on the demo project sends roughly 107,000 input tokens against 19,000
output. Most of that is the same material over and over — the shared rules, the project record and the evidence are
identical for every stage, and the earlier drafts are identical across the deliverable stages.

Caching matches on prefix, so the order of the prompt is what makes reuse possible. Each stage's prompt is built as
ordered blocks, stable material first:

| Block | Contents | Varies |
|---|---|---|
| `system` | The shared evidence and claim rules | Never, within a run |
| `user[0]` | Project record, accepted decisions, run inputs, evidence | Never, within a run |
| `user[1]` | The drafts of earlier stages | Grows as the run proceeds |
| `user[2]` | Agent brief, metrics, check results, task, output schema | Every stage |

The agent's own brief used to head the system prompt. That put the one thing that changes at the very front of the
prefix, so consecutive calls shared **12 to 20 characters** and nothing could be cached; it now sits with the task,
after the evidence. The live adapter marks the end of each stable block with `cache_control`, within the four
breakpoints the API allows, and blocks are only marked when more than one model stage will share them — writing a
cache costs more than reading it, so a prefix nothing will reuse is not written.

Simulating the prefix cache over a real run gives, for input alone:

| Workflow | Before | After |
|---|---|---|
| A — Audit (7 model calls) | $0.43 | $0.24 |
| B — Plan feature (7 calls) | $0.35 | $0.20 |
| C — Evaluate AI (4 calls) | $0.17 | $0.11 |

Those figures are reproducible: `npm run estimate` builds the real prompts, replays the demo output to size the
replies and prints the simulated reads and writes per workflow, with no key and no spend. It prints tokens, not
prices, because a price table baked into the repository would go stale and then mislead.

That is the benefit within a single run. A second run on the same project inside the cache's lifetime starts warm.
`usage.cache_read_input_tokens` and `cache_creation_input_tokens` are recorded per run and shown on the run page, so
the effect is visible rather than assumed — and `tests/prompt-caching.test.ts` asserts the prefix stays byte-identical
across stages, which is the property the whole thing depends on.

## Why these choices

- **Shared rules in one place.** Claim labels, excerpt verification and the budget live in `src/shared` and are used by
  the prompt builder, the checks, the API and the UI. A rule cannot be enforced in one place and forgotten in another.
- **Snapshots and fingerprints over "regenerate".** The interesting product problem is not generating a document; it is
  knowing when a document stopped being true. Hashes make that answerable, and it is why nothing is regenerated
  automatically.
- **Arithmetic in code.** Models are used for judgement and categorisation. Every number comes from TypeScript, and the
  check exists to catch the case where a model quotes one anyway.
