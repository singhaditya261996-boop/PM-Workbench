# Case study: PM Workbench

This covers the product decisions: who it is for, the bets behind it, what I cut, how I would know it works and
what comes next. For the engineering, see the [architecture](architecture.md). For the build process, see
[how it was built](how-it-was-built.md).

## The problem

AI can draft a PRD, a discovery brief or an evaluation plan in a minute, so the slow part is no longer writing the
document. It is deciding whether to trust it. AI drafts often read well and are wrong where nobody looks:

- A feature is described as built when it is only planned.
- A quotation does not appear in the source it cites.
- A figure such as "cuts review time by 60%" travels from a slide into a requirement with no evidence behind it.
- The document was true when it was written, but the evidence has since changed and nothing says so.

A better prompt won't fix these. They need checks outside the model and a record of who decided what.

## Who it is for

**The main user is a product manager making decisions from evidence of mixed quality**, such as a README, notes, a
results file and things stakeholders have said. They use AI to draft and are still responsible for the result.

**The second user is whoever reviews their work**, such as a manager or engineering lead signing something off.
They need to see quickly what is backed by evidence, what is only a proposal and what nobody knows.

I built it for my own product work first. Whether the need generalises beyond me is the first assumption in the
[validation plan](#riskiest-assumptions-and-how-i-would-test-them) below, and it is untested.

## What people use now and where it falls short

| What PMs use today | What it does well | What it leaves open |
|---|---|---|
| A chat assistant with a good prompt | Fast, flexible, writes well | Nothing checks citations, decisions get lost in the chat and there's no record of what a document relied on |
| AI writing inside a docs tool | The draft appears where the team already works | Nothing shows which claims have evidence, or notices when the evidence changes |
| A research repository | Links insights to their sources | Built to organise research, not to check documents drafted from it |
| Doing it by hand | Full control | Slow, and checking is the part that gets skipped under time pressure |

In every case, **checking the document is left to the reader, and nothing records when it stopped being true.**

## The bet

I made three product bets, one for each of these problems.

1. **Checks run in code, not in the model.** Quotes are matched character by character against their sources.
   Numbers in the evaluation workflow are calculated in TypeScript and compared with the model's. The model can't
   argue its way past either check.
2. **Agents propose and people decide.** No agent can accept a decision or a document. Every change needs a written
   reason, and the history is kept. This makes it a tool for making decisions, not just for producing documents.
3. **Documents keep track of what they rely on.** Each version records the evidence and decisions it cited. If one
   changes, the version is marked *needs review* and says what changed. Nothing is rewritten automatically.

The main workflow applies the same idea to AI features. "Is this feature good?" is usually too vague to answer, so
it asks whether the feature has been evaluated well enough for anyone to tell.

## What I cut, and why

The [product rationale](product-rationale.md) has the full list. These cuts mattered most:

- **No chat interface.** Chat hides where things came from. Whether something is proposed, accepted, out of date or
  failed a check is hard to see in a transcript.
- **No fuzzy quote matching.** Loose matching would weaken the one strict check. If a fair paraphrase fails, a
  reviewer should know.
- **No automatic rewriting of out-of-date documents.** That would destroy the audit trail. The tool flags the change
  and a person decides if it matters.
- **No effort estimates or dates.** Nothing in the evidence supports them, and people would quote them anyway.
- **No multi-user support, login or cloud.** They are real work and don't help answer the main question. I
  [wrote down what they would take](deployment-notes.md) instead of half-building them.
- **Six of the twelve document types are only templates.** They work, but they're labelled *template, not validated*
  so nobody mistakes them for the six I built and tested properly.

## How I would know it works

There are no users yet, so these are definitions, not results. The database already records what is needed to
calculate each one.

| Question | Measure | Why this measure |
|---|---|---|
| Do the checks catch real problems? | Share of live-run excerpts that fail, and of those, how many a person confirms were genuinely wrong rather than fair paraphrases | A check that mostly raises false alarms gets ignored, which is worse than no check |
| Does the output inform decisions? | Share of proposed decisions that a person acts on (accepts, rejects, defers or revises) rather than leaves untouched | An untouched proposal means the output was not useful enough to engage with |
| Does staleness detection matter? | Share of *needs review* flags that get resolved, by accepting again or writing a new version | If flags pile up, the feature is just noise |
| Is it trusted with the important work? | Number of accepted documents per project that cite verified evidence | The aim is documents someone stood behind, not documents drafted |
| **Guardrail** | Accepted versions that still contain an unverified quotation: target zero | The failure the whole product exists to prevent |

## Riskiest assumptions, and how I would test them

None of these is *Observed* yet, to use the tool's own labels.

| # | Assumption | Status | Cheapest test |
|---|---|---|---|
| 1 | PMs' main problem with AI-drafted documents is trust, not drafting speed | Unknown (only my own experience) | Five interviews: "Tell me about the last time an AI-drafted document was wrong. How did you find out?" |
| 2 | A live model's quotations pass the exact-match check often enough to be useful | Unknown (only hand-written fixtures so far) | One live run (`npm run record:runs`), then sort each failed quote into made up or paraphrased |
| 3 | PMs will gather and supply evidence rather than prompting from memory | Unknown | Usability session: give a PM their own project's README and notes; watch where they stop |
| 4 | Reviewers understand the five claim labels without being taught them | Inferred from the design, not tested | Show the findings page to five people with no explanation; ask what *Reported* means |
| 5 | Staleness flags lead to action rather than being dismissed | Unknown | Requires use over weeks; measure the flag-resolution rate above |

I would test assumption 2 first because it is cheap and could sink the main idea. If a real model mostly fails the
check with fair paraphrases, I need to change how agents are told to quote before doing any interviews.

## What comes next

**Now**
- A live run to test assumption 2. It needs one command once there is an API key, and the recorded output replaces
  the fixtures in the demo.
- Use the tool on itself: audit this repository and publish what it finds, including its mistakes.

**Next**
- Five interviews and five usability sessions (assumptions 1, 3 and 4).
- Collect human ratings inside the tool. The evaluation workflow keeps reporting that they're missing.

**Later**
- Read a repository at a specific commit, so "what has been built" comes from the code and not just the README.
- Compare two runs to show which findings changed as the evidence did. That would make the audit trail useful over
  months.

**What would change this order:** if most quote failures turn out to be fair paraphrases, I would fix quoting first.
If interviews show trust isn't the problem, I would rethink the idea before building more.

## What the build taught

- **Asking about cost early changed the design.** Most of the cost was input, because the same evidence was sent at
  every step. I restructured the prompts so the repeated text could be cached.
- **Tests need to behave like users.** The end-to-end tests filled fields in one go and missed a bug that dropped
  every keystroke after the first. They now type one character at a time.
- **Reproduce a bug before believing the diagnosis.** A code review blamed one problem on the wrong limit.
  Reproducing it showed the real cause, and the fix needed a product decision: text cut off by the context limit is
  now marked *unverifiable*, not made up.
- **Try a redesign on one screen first.** It took one extra round, but a wrong direction would only have cost one
  screen.
