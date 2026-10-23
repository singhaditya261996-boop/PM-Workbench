# Known limitations

## What this version deliberately does not do

- No authentication, multi-user support, billing or cloud infrastructure. It is a local, single-user tool.
- No write access to any product repository, and no code execution of any kind — uploaded code is text.
- No messages, emails, tickets or published content.
- No live execution of evaluation cases. Results are supplied; PM Workbench parses and scores them.
- No URL fetching. URLs are stored as unfetched references.
- No open-ended agent loops and no general multi-agent framework. Three fixed workflows with declared stages.

## What it cannot tell you

- **Whether anyone wants the product.** It can only work with the evidence you supply. If you have no user research,
  every demand claim will come back Unknown, which is the correct answer rather than a gap in the tool.
- **How long anything will take.** No effort estimate, duration or date is produced anywhere, because nothing in the
  evidence supports one.
- **Whether an AI feature is good.** It assesses whether the feature is *evaluated* well enough to judge, computes the
  metrics the supplied results allow, and names what is missing.

## Gaps in the current build

- **PDF, DOCX and spreadsheet ingestion are unsupported.** No extraction library is bundled; these are rejected with an
  explanation. Paste the text, or export to CSV or Markdown.
- **Excerpt verification is exact-substring.** A correct paraphrase fails, and a reviewer has to judge. Fuzzy matching
  was left out deliberately: a loose match would weaken the one check the rest of the system leans on.
- **The deliverable editor edits structure, not rich text.** Sections, headings, bodies and citations; no formatting.
- **Diffs are line-level** between consecutive versions. Fine for prose, coarse for restructuring.
- **Deliverable types 7-12 ship as configured templates** marked *template, not validated* everywhere. Their prompts
  and section schemas exist and work; they have not been exercised against fixtures as the core six have.
- **One process, one database.** Two instances pointed at the same file would race; runs are tracked in memory.
- **Cancellation takes effect between stages.** A stage already in flight finishes first.
- **Retry re-runs a stage from the start.** There is no partial-output resume within a stage.
- **Usage is recorded, cost is not.** Token counts come back from the provider; no price table is applied, because a
  stale price table is worse than none.
- **The instruction scan is a signal, not a defence.** It catches obvious instruction-shaped text. The real protection
  is that evidence is delimited, declared as data, and that outputs are checked afterwards.

## About the demo project

ReviewFlow is synthetic. Its README, notes, code excerpt, requirements, limitations, one-pager, stakeholder note and
13 test cases were all written for this demo. Its numbers are real computations over made-up data. Nothing about it
should be read as a claim about a real product, and the application labels it synthetic everywhere it appears.
