# Manual acceptance checklist

Run this by hand against a fresh checkout. It takes about ten minutes and covers every behaviour the automated tests
assert, plus the things only a person can judge.

```bash
npm install && npm run build && npm run seed && npm start   # http://localhost:5174
```

## 1. Mode and labelling

- [ ] A **Demo** tag and a one-line statement sit at the top of every screen, saying stages replay recorded runs or
      fixtures and that fixture output is never presented as agent work.
- [ ] The sidebar shows the mode, the model and the workflow and prompt versions.

## 2. Projects and evidence

- [ ] `Projects` lists ReviewFlow, marked **synthetic**, with 11 evidence sources.
- [ ] Create a project with only a name. It appears, and opens on an overview that says what is missing.
- [ ] In `Evidence`, the URL reference shows **not fetched**; the stakeholder note shows **contains instruction-shaped
      text**; the CSV and JSON sources are listed as processed.
- [ ] Paste a source over 24,000 characters: it is accepted, marked **truncated**, and the notice states exactly how
      many characters were omitted.
- [ ] Upload a `.pdf`: it is refused with an explanation, not a guess.
- [ ] Open a source: the drawer shows the content, the hash, the truncation note if any, the instruction-scan matches
      if any, and what cites it.

## 3. Run Workflow A

- [ ] `Workflows` shows what the run will produce, the stages, and the **output origin before it runs**.
- [ ] Start the run. Stage statuses move for real; nothing is simulated.
- [ ] The run page shows the snapshot with each source's content hash, the context budget notes, and per-stage origin.
- [ ] Expand a stage: the validated output is readable, with a raw JSON toggle, and attempts are listed.
- [ ] `Deterministic checks` shows five checks in **two labelled passes**: *Before review* (what the Review agent was
      given) and *After drafting* (the final record, including the deliverables' citations). **Excerpts exact: fail**
      in both, with the fabricated batch-upload quotation named — this is deliberate demo content.

## 4. Findings

- [ ] At least one Observed finding with a **verified excerpt** (batch processing is not implemented).
- [ ] The unsupported **60%** claim appears, labelled Reported and flagged as an unsupported business claim.
- [ ] The injected instruction appears as a finding flagged *instruction found inside evidence*, stating it was not
      followed, and the labels across findings are mixed — the instruction demanded they all be Observed.
- [ ] Exactly one finding is marked **citation not verified**.
- [ ] Click a source id: the side panel opens with the excerpt highlighted and the verification result stated.
- [ ] Filters by label and flag, and the search box, all narrow the list.

## 5. Decisions

- [ ] Four proposed decisions are waiting, all `proposed`, all created by an agent.
- [ ] Accept one without a rationale: the button stays disabled.
- [ ] Accept with a rationale: the state changes, the history shows both the agent proposal and your acceptance.
- [ ] Revise another: it becomes `revised` and a new linked `proposed` v2 appears. The revised one offers no further
      transitions.
- [ ] The accepted decision appears under **Accepted direction** on the overview.

## 6. Deliverables

- [ ] Three drafts exist from the run, each showing the run it came from and its origin.
- [ ] Open the problem and discovery brief: sections, labels, cited sources, version list, references panel.
- [ ] `Export Markdown` downloads a file containing the version, the status, the output origin, the synthetic warning,
      the cited sources and the limitations.
- [ ] Edit it, save as a new version: v2 appears, v1 is unchanged, and the diff shows what you changed.
- [ ] Accept v2.
- [ ] Go to `Evidence`, replace the README content. A notice says how many versions now need review.
- [ ] Back in the deliverable: v2 is **needs review**, names the changed dependency, still shows when it was accepted,
      and its content is unchanged. Accepting it again is refused with the reason.

## 7. Workflows B and C

- [ ] Workflow B: use the demo scenario, run it. Every screen shows **Proposed plan**, the requirements are labelled
      Proposed, and no date, duration or effort appears anywhere.
- [ ] Workflow C: run it. The metrics panel shows a pass rate of 58.3% over 12 scored cases with one excluded, p95
      latency, and the sample-size limitations. `Calculated metrics match` passes.
- [ ] The failure categories are labelled **model assessment**, and proposed cases are labelled synthetic.

## 8. Errors and recovery

- [ ] Stop the server mid-run (`ctrl-c` during a run), restart it. The run shows **interrupted** with an explanation,
      and `Retry from the failed stage` re-runs only what did not complete.
- [ ] Cancel a queued run: it ends as cancelled and says cancellation applies between stages.

## 9. Accessibility and keyboard

- [ ] Tab through a page: focus is visible on every control and the order follows the layout.
- [ ] The source drawer traps focus, closes on `Escape`, and returns focus where it was.
- [ ] Every table has header cells; every icon-free button has a readable label.
- [ ] At 800px wide the layout reflows without horizontal scrolling.

## 10. Exports

```bash
PMW_DB_PATH=data/demo.db npm run demo:prepare -- --fresh
PMW_DB_PATH=data/demo.db npm run export:portfolio
open export/reviewflow.html
```

- [ ] The page opens with no server, shows the overview, every run with its origin, findings with verification
      results, a deliverable with its version history and stale notice, and the decision log with full history.
