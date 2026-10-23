# Agents and permissions

The four agents are constrained workflow stages with fixed inputs and validated structured outputs. They are not
autonomous processes: nothing runs in the background, nothing loops freely, and nothing happens without a run you
started.

## Discovery and Research Agent

**Does:** identifies the target user, the buyer, the problem and the existing alternatives; synthesises the supplied
research and evidence; identifies assumptions, contradictions and missing evidence; proposes discovery or validation
activities.

**Produces:** the problem and discovery brief, the evidence register as findings, and prioritised assumptions and open
questions.

**Rules enforced in its prompt and checked afterwards:**
- Never invent customer interviews, quotations, adoption or willingness to pay.
- Public discussion of a problem does not prove demand for this product.
- No external research is performed in this version; where that limits a finding, it says so.

## Product Planning Agent

**Does:** works from the accepted project context and the evidence; compares credible options; drafts strategy,
requirements, scope and prioritisation; explains trade-offs and dependencies.

**Produces:** the planning recommendation, PRD, MVP scope and backlog, roadmap, and proposed decisions.

**Rules:**
- Implemented and proposed behaviour are kept in separate lists; anything unclear is named as unclear, with the reason.
- No effort estimates, deadlines or business outcomes. Sequencing is expressed as dependencies, never durations.
- Where engineering, design, commercial, legal or data input is required, it says so instead of guessing.

## Evaluation and Insights Agent

**Does:** designs validation approaches; analyses supplied metrics and test results; identifies AI failure patterns;
recommends evaluation coverage, experiments and release criteria.

**Produces:** the measurement plan, validation plan, AI behaviour specification, evaluation cases and scoring rubric,
an evaluation report when results exist, and quality, latency and cost considerations.

**Rules:**
- Designing an evaluation is different from running one, and the output says which it is.
- Missing results stay missing. No score is ever estimated.
- Synthetic cases are labelled synthetic.
- Its own assessments are labelled model assessments and are never presented as human validation.
- Sample sizes, exclusions and limitations are reported every time.
- Every number comes from the code-computed metrics it is given; the deterministic check compares anything it quotes
  against the computed value.

## Product Review Agent

**Does:** checks the drafts against the evidence and the shared record; flags unsupported claims, contradictions and
ambiguous ownership; checks consistency across requirements, metrics, scope and evaluation criteria; prepares a
concise decision summary.

**Produces:** review findings, required corrections, unresolved questions, proposed next actions, and an accurate
summary suitable for interview or portfolio use.

**Structural independence:** it receives only (a) the evidence, (b) the shared record, (c) the draft outputs and
(d) the results of the deterministic checks. It never sees the drafting agents' prompts, and it always runs after the
checks. A test asserts this.

**Rules:**
- Factual errors are reported separately from reasonable differences in judgement.
- Output is not approved because it sounds convincing.
- Its recommendation is advice to a person. Human acceptance is required before any draft becomes an accepted decision.

## Permissions

These appear verbatim in the application, on the project overview.

**Agents may:** read the evidence sources selected for a run; analyse that evidence and the accepted project record;
draft documents and label every claim; propose actions, decisions and evaluation cases; save versioned draft outputs.

**Agents may not:** modify any product repository or write code anywhere; send messages, email or create external
tickets; commit to deadlines, effort estimates or business outcomes; provision infrastructure or spend beyond the
configured model usage; publish material or fetch URLs; change a decision state or accept a deliverable version.

The last one is the load-bearing boundary: `proposeDecision` is the only way an agent can create a decision and it can
only create it in the `proposed` state; `transitionDecision` and `acceptVersion` are reachable only from user actions.
