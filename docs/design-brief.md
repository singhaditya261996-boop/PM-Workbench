# PM Workbench — design brief

> **Superseded, and kept as the record.** This brief described the interface before the redesign. The direction that
> came out of it, and what was built, are in [design-direction.md](design-direction.md). Section 3 below is now a
> description of what the application used to look like.

A handoff for a visual redesign. The product works; the interface is functional and generic, and that is what needs
fixing. Screenshots of the pre-redesign interface are in `docs/screenshots/share/` (the files without a `redesign-` prefix).

---

## 1. What the product is

**PM Workbench turns the scraps you already have about a project — a README, some notes, a few source files, a
results CSV — into product management work you can actually trust.** Four constrained AI agents (Discovery, Planning,
Evaluation, Review) draft findings, requirements, evaluation packs and decisions. Nothing they produce is accepted
automatically.

Two things make it different from a chat window with a good prompt, and the interface exists to make both of them
legible:

1. **A human decision layer.** Agents may only *propose*. A person accepts, rejects, defers or revises — always with a
   written rationale, always kept in history. Documents are versioned, and when the evidence underneath one changes,
   that version is marked *needs review* with the changed dependency named. An accepted document is flagged, never
   silently rewritten.
2. **Checks that run in code, not in the model.** Every quotation an agent produces is verified character-for-character
   against the source it cites. Every number in an evaluation is computed in TypeScript, and the model's quoted
   figures are compared against it. Failures are shown as failures.

**Who uses it:** one product manager, on a laptop, doing real work — not a demo. Sessions are long and reading-heavy.
The emotional register is *a careful colleague*, not *an AI assistant*. The user's core question on every screen is
some version of **"can I rely on this, and what changed?"**

---

## 2. The screens

Desktop-first, usable down to about 800px. Fixed left sidebar, single content column, hash routing.

| Screen | Its job | Dominant content |
|---|---|---|
| **Projects** | Pick or create a project | Table, create form |
| **Overview** | Answer "where does this stand and what needs me?" | Stat row, recommended next action, project record, accepted decisions, evidence summary, latest run, items awaiting decision, agent permissions panel |
| **Evidence** | Add, inspect, edit and remove the sources agents may read | Add-source tabs (paste / upload / URL), table of sources with processing status, slide-over drawer with full content |
| **Workflows** | Set up a run: pick workflow, mode, evidence, scope | Three workflow choices, "what this will produce", stage list, evidence picker with checkboxes |
| **Run detail** | Watch a run honestly and inspect what each stage produced | Live stage list with real statuses, snapshot with content hashes, deterministic check results, expandable stage output, metrics |
| **Findings** | Read every claim with its label, source and verification result | Filter bar, long list of finding cards with quoted excerpts; clicking a source id opens a drawer with the quotation highlighted |
| **Deliverables** | See which documents exist and which have gone stale | Table with version and status |
| **Deliverable detail** | Read, edit, version, diff, accept and export a document | Two columns: document body + version list, references, section schema |
| **Decisions** | Accept / reject / defer / revise, with rationale and full history | Decision cards with action buttons and expandable history |
| **Run history** | Every run, its origin and its outcome | Table |

A **static read-only export** (`export/reviewflow.html`) mirrors the overview, findings, a deliverable and the
decision log as a single self-contained page. It shares the palette but has its own simpler layout, and it is the
thing a stranger sees first — worth designing deliberately.

---

## 3. How it currently looks

Hand-written CSS, no framework, no component library, ~750 lines in one file (`src/web/styles.css`).

- **Type:** system stack only (`-apple-system, Segoe UI, Roboto…`), 15px base, 1.55 line height. Monospace
  (`ui-monospace, SF Mono, Menlo`) for ids, hashes and quoted excerpts. No display face, no typographic personality.
- **Palette:** one muted navy accent `#1f3a5f`; everything else is greys plus four semantic colours — green `#1d6b45`,
  amber `#8a5a00`, red `#a32020`, blue `#1f4e79` — each with a soft background variant. Full dark-mode token set via
  `prefers-color-scheme`.
- **Surfaces:** `--bg #f6f7f9` behind white cards, 1px `#d4d9e0` borders, 8px radius, a barely-there shadow.
- **Components:** `Panel` (used 37 times), `Badge` in five tones, `Stat`, `Drawer` (slide-over, focus-trapped), tables
  (9), definition lists, `banner` in four tones, two-step `ConfirmButton`, a line-level diff view.
- **No icons at all.** No illustration, no empty-state art, no loading skeletons — loading is the word "Loading…".

**Why it reads generic, honestly:**

- **Every section is the same white rounded box.** A stat row, a legal-style permissions panel and a 40-item findings
  list all get identical treatment, so nothing tells you what matters on a screen.
- **Five competing badge vocabularies at the same visual weight.** Claim labels (Observed / Reported / Inferred /
  Proposed / Unknown), excerpt verification, output origin, decision state, version status — all small pills, all
  fighting. The Findings screen can show four pills above a single sentence.
- **Hierarchy is carried almost entirely by colour pills**, barely at all by scale, weight or spacing. The Overview's
  most important element (the recommended next action) looks like everything else.
- **Tables everywhere**, including where the content is prose.
- **No visual anchors.** The deliberate "no decorative AI imagery" rule was followed so strictly that there is nothing
  for the eye to land on, and screens of dense text run together.
- **The document reading experience is cramped** — the deliverable body sits in a half-width column at the same
  measure and density as a settings panel, when it is the thing people spend the most time reading.

---

## 4. Constraints to respect

**Hard rules (they are the product's position, not aesthetic preference):**
- No decorative AI imagery, no glowing orbs, no heavy gradients, no chat-style interface.
- Nothing may imply an output is verified, accepted or complete when it is not. Status is load-bearing, never
  decorative.
- Accessible contrast, visible focus on every control, sensible focus order, full keyboard operation. Drawers trap
  focus and restore it on close.
- Light and dark must both work; the dark theme is real, not an afterthought.
- Semantic colour must survive colour-blindness — never colour alone to distinguish *verified* from *not verified*.

**Worth keeping:** the quiet, text-forward register; the monospace treatment of ids, hashes and quotations; the
slide-over for reading a source beside a claim.

---

## 5. What I would most like from a redesign

1. **A hierarchy that isn't all boxes** — make the one thing that matters on each screen visibly the one thing that
   matters, especially on the Overview and in a run.
2. **One coherent status system** that can carry five semantic vocabularies without the screen turning into confetti —
   probably fewer pills, more use of position, weight and rule-lines.
3. **A real reading experience for deliverables** — proper measure, rhythm and typographic contrast for a document
   someone reads for ten minutes, distinct from the dense operational screens.
4. **A distinctive but sober identity** — something that reads as an instrument rather than a dashboard template, with
   a typeface choice and a palette that aren't the system defaults.
5. **Honest, designed empty and loading states** — this app deliberately says "Unknown", "not fetched" and "no score
   exists" a lot, and those moments are currently plain grey text when they are actually the product's whole point.
