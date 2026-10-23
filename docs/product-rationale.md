# Product rationale

## The problem this is built for

Tools that generate PM documents are easy to build and hard to trust. The failure is never that the output is badly
written; it is that the output is confidently wrong in ways nobody notices — a requirement that describes a feature as
built when it is not, a quotation that is not in the document, a time-saving figure that originated in a slide.

So the question this tool answers is not "can a model write a PRD". It is: **when a model writes a PRD, what can you
check, and what happens when the evidence underneath it changes?**

## What got the depth, and why

**The human decision layer.** Agents propose; people decide. That is the whole difference between a tool that produces
documents and a tool that supports a decision. The state machine, the mandatory rationale, the preserved history and
the deliberate refusal to let an agent accept anything are the product, not the plumbing.

**Staleness detection.** Generating a document is the easy half. Knowing that a document stopped being true — because
a cited source changed, was removed, or a decision it depended on moved state — is the half that decides whether you
can rely on last month's PRD. Versions store a fingerprint of what they relied on, and the system flags rather than
regenerates, because an accepted document that silently rewrites itself is worse than a stale one.

**Evaluation readiness.** The question "is this AI feature good?" is usually unanswerable. The useful question is "is
it evaluated well enough that someone could tell?" — coverage, rubric, failure shapes, what is missing, and what would
have to be true before release. That reframing is the headline feature, and it is why Workflow C computes every number
in code and labels every model judgement as a model assessment.

## What was deliberately left out

- **Fuzzy excerpt matching.** A loose match would make the one hard check soft. A paraphrase that fails verification is
  information, not a bug.
- **Automatic regeneration of stale documents.** The system flags and names the changed dependency. A person decides
  whether it matters. Anything else quietly destroys the audit trail.
- **Effort estimates and dates.** Nothing in the evidence supports them, and a plausible number is worse than no
  number because it will be quoted back.
- **An agent that fetches, writes or sends.** Every boundary removed is a class of harm removed, and none of them were
  needed to answer the question the tool exists for.
- **A chat interface.** Chat hides provenance. The interesting state — what is proposed, what is accepted, what is
  stale, what failed a check — does not fit in a transcript.
- **Cost estimates.** Token usage is recorded; prices are not, because a stale price table is worse than none.

## Why six deliverables in depth and six as templates

The six implemented in depth (discovery brief, PRD, MVP scope, measurement plan, AI evaluation pack, performance
review and decision log) are the ones the three workflows actually produce, so they get full prompts, section schemas,
fixtures and tests. The other six are configured templates that work and are marked *template, not validated*
everywhere they appear. Shipping them unlabelled would be the exact failure this tool exists to prevent.

## Why a synthetic demo project

ReviewFlow exists so the machinery can be seen working end to end without anyone's real project. It contains, on
purpose: a requirement that contradicts the implementation notes, an unsupported business claim, an evidence file
carrying an instruction aimed at the assistant, a test set whose count disagrees with the README, and one agent
quotation that fails the excerpt check. Each of those exercises a different part of the system, and each is labelled
synthetic so no reader mistakes it for a result.

## What I would build next

1. **Evidence connectors that respect the rules** — reading a repository at a pinned commit, so "what is implemented"
   can be answered from code rather than from a README, with the same hashing and labelling.
2. **A run comparison view** — two runs over different snapshots, showing which findings changed and why, which is
   what makes the audit trail useful over months rather than within one session.
3. **Human evaluation capture** — the one thing the evaluation workflow keeps saying is missing is a human rating.
   Collecting those inside the tool would close the loop its own output asks for.
