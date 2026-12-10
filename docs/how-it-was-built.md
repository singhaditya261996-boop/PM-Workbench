# How this was built

PM Workbench was built with Claude Code, Anthropic's coding agent. I wrote the brief and made the product calls; the
agent wrote the code, the tests, the fixtures and the documentation. This page says plainly who did what, because for
an AI-assisted build the process is as much the point as the result.

## The brief came first

Before any code existed I wrote one brief, [reproduced here](original-brief.md). It set:

- **What the tool is for** — the six questions it has to answer, and the two features to polish most.
- **What not to build** — no authentication, no write access to repositories, no URL fetching, no open-ended agent
  loops.
- **Five gated milestones** — each with an acceptance gate, and the rule that a milestone is only complete when its
  checks pass and are recorded.
- **A QA list** — including a deliberately fabricated quotation and an injected instruction, so the checks would be
  shown to fire rather than assumed to.

The agent built against it milestone by milestone, committing at each gate. [PROGRESS.md](../PROGRESS.md) records
every gate and the evidence for each check.

## The calls that were mine

- **Cost before spending.** Before any live run, I asked what one would cost. The answer — input dominates, because
  the same evidence is resent on every call — led to restructuring the prompts so that repeated material can be
  cached.
- **What the code review found.** I asked the agent for a high-effort review of its own code. It found six defects.
  Two were plain bugs. Four needed a product decision, and I chose each fix: a second check pass rather than
  reordering the workflow; a separate *unverifiable* state, so text cut by the context budget is not reported as
  fabricated; stage visibility set per workflow; and background runs for drafting a single document.
- **The design.** I asked for a proposed direction rather than supplying one, had it built on one screen first,
  approved it, and only then had it rolled across the app.
- **Publishing.** Public and MIT-licensed.

## What wasn't taken on trust

- Every code-review finding was reproduced with a script before it was reported. One theory turned out wrong — the
  excerpt bug came from the per-run context cap, not the per-source cap — and the reproduction is what caught it.
- Every fix ships with a regression test that was confirmed to fail against the unfixed code.
- The end-to-end tests had missed a bug that swallowed every keystroke after the first in the evidence editor,
  because they set field values in one go rather than typing. The regression tests now type character by character.
- Cost figures are labelled as simulations until a live run measures them.
