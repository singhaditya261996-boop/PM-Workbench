# Case study: PM Workbench

A three-minute read covering the product decisions: who it is for, what it bets on, what was cut, how I would know it
works, and what comes next. The engineering detail lives in the [architecture](architecture.md); the build process
in [how it was built](how-it-was-built.md).

## The problem

AI can now draft a PRD, a discovery brief or an evaluation plan in a minute. The bottleneck has moved from *writing*
the document to *trusting* it. Drafted product documents fail in a particular way: they read well and are wrong
where nobody looks.

- A feature is described as built when it is only planned.
- A quotation does not appear in the source it cites.
- A figure such as "cuts review time by 60%" travels from a slide into a requirement with no evidence behind it.
- The document was true when it was written, but the evidence has since changed and nothing says so.

A better prompt cannot fix any of these. They need checks that run outside the model, and a record of who decided
what.

## Who it is for

**Primary user: a product manager making decisions from mixed-quality evidence** — a README, some notes, a results
file, a stakeholder's claims — who uses AI to draft and remains accountable for what the draft says.

**Secondary user: whoever reviews that PM's work** — a manager, an engineering lead, a stakeholder signing something
off. They need to see at a glance what is backed by evidence, what is a proposal, and what nobody actually knows.

I built it for my own product work first. Whether the need generalises beyond me is the first assumption in the
[validation plan](#riskiest-assumptions-and-how-i-would-test-them) below, and it is untested.

## The alternatives, and what each leaves open

| What PMs use today | What it does well | What it leaves open |
|---|---|---|
| A chat assistant with a good prompt | Fast, flexible, good prose | Nothing checks a citation; decisions live in a transcript; no record of what a document relied on |
| AI writing inside a docs tool | The draft lands where the team already works | The draft is just text: nothing marks which claims are evidenced, and nothing notices when the evidence changes |
| A research repository | Insights linked back to their sources | Built for organising research, not for checking documents an AI drafted from it |
| Doing it by hand | Full control | Slow, and the checking is exactly the part that gets skipped under time pressure |

The gap is the same in every row: **checking a document is left to whoever reads it, and nothing records when it
stopped being true.**

## The bet

Three product bets, each one a direct answer to a failure above.

1. **Checks that run in code, not in the model.** Every quotation is matched character for character against the
   source it cites. Every number in the evaluation workflow is computed in TypeScript, and the model's figures are
   compared against those. A check that the model can talk its way past is not a check.
2. **Agents propose; people decide.** No agent can accept a decision or a document. Every change of state needs a
   written rationale, and the history is kept. This is what turns a document generator into something that supports
   decisions.
3. **Documents know what they rely on.** Each version records a fingerprint of the evidence and decisions it cited.
   When one of those changes, the version is flagged *needs review* and names the dependency that changed. It is never
   rewritten.

The headline workflow, evaluating AI quality, applies the same thinking to AI features themselves. It does not ask "is
this feature good?", which is usually unanswerable. It asks "is it evaluated well enough that anyone could tell?"

## What I cut, and why

The full list is in the [product rationale](product-rationale.md). The cuts that shaped the product most:

- **No chat interface.** Chat hides provenance. The state that matters — proposed, accepted, stale, failed a check —
  does not fit in a transcript.
- **No fuzzy excerpt matching.** A loose match would make the one hard check soft. A correct paraphrase that fails is
  information for a reviewer, not a bug.
- **No automatic regeneration of stale documents.** A document that silently rewrites itself destroys the audit trail.
  The tool flags the change; a person decides whether it matters.
- **No effort estimates or dates.** Nothing in the evidence supports them, and a plausible number gets quoted back.
- **No multi-user, authentication or cloud.** All of these are real work, and none of them answers the core
  question. What they would take is [written down](deployment-notes.md) rather than half-built.
- **Six of the twelve document types are templates.** They work, but they ship labelled *template, not validated*
  rather than presented as the equal of the six built and tested in depth.

## How I would know it works

There are no users yet, so these are definitions, not results. Each can be computed from what the database already
stores — decision events, version states, excerpt results, check results — with no extra instrumentation.

| Question | Measure | Why this measure |
|---|---|---|
| Do the checks catch real problems? | Share of live-run excerpts that fail, and of those, how many a person confirms were genuinely wrong rather than fair paraphrases | A check that mostly raises false alarms gets ignored, which is worse than no check |
| Does the output inform decisions? | Share of proposed decisions that a person acts on (accepts, rejects, defers or revises) rather than leaves untouched | An untouched proposal means the output was not useful enough to engage with |
| Does staleness detection matter? | Share of *needs review* flags resolved — re-accepted, or superseded by a new version — rather than left open | If flags pile up unresolved, the feature is noise |
| Is it trusted with the important work? | Number of accepted documents per project that cite verified evidence | The aim is documents someone stood behind, not documents drafted |
| **Guardrail** | Accepted versions that still contain an unverified quotation: target zero | The failure the whole product exists to prevent |

## Riskiest assumptions, and how I would test them

These are labelled with the tool's own vocabulary: none of them is *Observed* yet.

| # | Assumption | Status | Cheapest test |
|---|---|---|---|
| 1 | PMs' main problem with AI-drafted documents is trust, not drafting speed | Unknown — my own experience only | Five interviews: "Tell me about the last time an AI-drafted document was wrong. How did you find out?" |
| 2 | A live model's quotations pass the exact-match check often enough to be useful | Unknown — only hand-authored fixtures so far | One live run (`npm run record:runs`), then classify every failed excerpt as fabrication or paraphrase |
| 3 | PMs will gather and supply evidence rather than prompting from memory | Unknown | Usability session: give a PM their own project's README and notes; watch where they stop |
| 4 | Reviewers understand the five claim labels without being taught them | Inferred from the design, not tested | Show the findings page to five people with no explanation; ask what *Reported* means |
| 5 | Staleness flags lead to action rather than being dismissed | Unknown | Requires use over weeks; measure the flag-resolution rate above |

Assumption 2 is first because it is the cheapest test and could invalidate the core bet. If a real model fails the
exact-match check on most fair paraphrases, the first job is changing how agents are told to quote — before any
interviews.

## What comes next

**Now**
- The live run (assumption 2). One command once an API key is set; it replaces the fixtures in the demo with
  recorded model output.
- Point the tool at itself: run the audit workflow on this repository, and publish what it finds, including what it
  gets wrong.

**Next**
- Five interviews and five usability sessions (assumptions 1, 3 and 4).
- Capture human evaluation ratings inside the tool. The evaluation workflow keeps reporting that human ratings are
  missing; collecting them would close the gap its own output points to.

**Later**
- Read a repository at a pinned commit, so "what is implemented" can be answered from code rather than a README.
- A run comparison view: two runs over different evidence, and which findings changed. This is what makes the audit
  trail useful over months rather than within one session.

**What would change this order:** if the live run shows most excerpt failures are fair paraphrases, quoting comes
before everything else. If interviews show trust is not the problem, the bet itself needs rethinking before any
more is built.

## What the build taught

- **Asking for the cost first changed the architecture.** The first answer showed input dominates, because the same
  evidence is resent at every stage. That led to restructuring every prompt so that repeated material can be cached.
- **Acceptance tests must behave like a user.** The end-to-end tests set form fields in one go and missed a bug that
  dropped every keystroke after the first. They now type character by character.
- **A plausible diagnosis is not a confirmed one.** One code-review finding was blamed on the wrong limit. Reproducing
  it before fixing found the real cause, and the fix — a separate *unverifiable* state — was a product decision, not
  just a code change: text cut by the context budget should not be reported as fabricated.
- **Pilot before rollout.** The redesign was built on one screen and judged there before it touched the rest. That cost
  one extra round, and meant that a wrong direction would have cost one screen rather than all of them.
