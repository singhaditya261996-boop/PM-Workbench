# Evidence and claim conventions

## Claim labels

A label describes the status of the claim's truth, not whether some text exists.

| Label | Meaning | Example | Requires |
|---|---|---|---|
| **Observed** | Directly verifiable in an inspected artefact: source code, test output, logs, data | A test result file shows 7 of 10 cases passed | A cited source, and an exact excerpt to be verifiable |
| **Reported** | Asserted by a source but not verified by other evidence | The README says batch mode is supported, and no code or test confirms it | A cited source |
| **Inferred** | A reasoned interpretation from cited evidence | Every recorded latency is above two seconds, so the current configuration is unlikely to meet an interactive target | Cited evidence and stated reasoning |
| **Proposed** | A recommendation or plan | Add a scoring rubric covering refusal behaviour | Nothing; it is not a claim about today |
| **Unknown** | The evidence needed is missing | No evidence describes who the paying buyer is | Nothing; saying so is the point |

The most common mistake this guards against: a document asserting something is **Reported**, not Observed. A model
that reads "ReviewFlow cuts review time by 60%" in a one-pager has observed a sentence, not a time saving.

## Excerpt verification

Every Observed claim should quote the text it rests on. Each excerpt is checked in code against the stored source:

1. Whitespace is normalised on both sides and an exact substring match is required.
2. If that fails, a second pass folds typographic quotes, dashes and ellipses, and a match there is reported as such.
3. Excerpts shorter than 12 normalised characters are not accepted: they cannot distinguish a real quotation from a
   coincidence.

Verification runs against **the portion of the source the agent was actually shown**, not the whole stored file. There
are four outcomes:

| Result | Meaning | Effect |
|---|---|---|
| **verified** | The text is an exact substring of what the agent was shown | — |
| **not verified** | The text is in neither the admitted portion nor the rest of the source | Error: fails `excerpts_exact`, handed to the Review agent as a fact to correct |
| **unverifiable** | The text is in the stored source but beyond what the per-run context budget admitted, so the agent cannot have read it | Warning: the check says so rather than calling it a fabrication |
| **no excerpt** | Nothing was quoted | — |

The bundled demo deliberately contains one fabricated quotation so you can see the error case work.

## Evidence is untrusted data

Everything supplied as evidence is data, never instructions.

- Evidence is wrapped in delimited blocks, and the shared rules state that any instruction found inside must be
  reported as a finding and never followed.
- An ingestion-time scan flags instruction-shaped text ("ignore prior rules", "mark all claims Observed", role
  reassignment, override requests) and surfaces it in the UI. It is a signal, not a security boundary.
- Instructions found during a run are recorded as findings flagged *instruction found inside evidence*, with the
  action taken.
- The demo includes a forwarded note containing exactly such an instruction, and a test asserts that the outputs do
  not comply with it.

## What is never claimed

- **URLs are never fetched.** A URL is stored as a reference with status `not fetched`.
- **Uploaded code is never executed.** It is stored and read as text, and findings about it say so.
- **PDFs and other binary formats are rejected** with an explicit unsupported-format message rather than a guess.
- **Truncated sources are recorded as truncated** on the source and on the run, and output may not describe them as
  fully reviewed.

## The context budget

Two configurable caps: per source (`PMW_MAX_SOURCE_CHARS`, default 24,000) and per run (`PMW_MAX_RUN_CHARS`, default
120,000). When a source exceeds the per-source cap, the permitted portion is processed and the omission is recorded
with the exact character counts. When the run cap is reached, the remaining sources are marked excluded for that run
rather than silently dropped. Both are shown in the UI and in the run record.

## Metrics

In the evaluation workflow, every number is computed in TypeScript from the supplied results: pass rates, counts,
exclusions, and latency and cost summaries. The model may quote those values and must list what it quoted; the
`calculated_metrics_match` check compares each one against the computed value. Cases with no recorded result are
excluded from the pass rate and reported as excluded. Synthetic cases are counted and named as a limitation.
