# Design direction

Screenshots of every redesigned screen are in `docs/screenshots/share/`, prefixed `redesign-`.

Direction for the redesign, written against the five problems in `design-brief.md`. Built as a pilot on the Overview,
agreed, then rolled across every screen.

## The idea: an instrument, not a dashboard

PM Workbench measures and records. It verifies quotations, computes metrics, tracks what changed and who decided
what. The interface should read like a well-set technical record — paper, ink, hairlines, tabular numerals — rather
than a SaaS dashboard. Quiet by default, so the few things that genuinely need attention can be loud.

## Four rules

**1. Colour is rationed, and it means something.**
Everything is ink on warm paper. Colour is spent in exactly three places: one ochre accent for *this needs you*,
green and red for *a check passed or failed*, and the claim labels. Nothing else is coloured — no decorative accents,
no coloured section headers. This is what kills the confetti problem by construction rather than by restraint.

**2. Hierarchy comes from type and rule, not from boxes.**
Today every section is the same white rounded card, so a four-number stat row and a legal-style permissions panel
carry identical weight. Sections are now set with a heading, a hairline and space. A box means *a discrete object you
can act on* — a finding, a decision, a source — and nothing else.

**3. One chip family.**
Claim labels (Observed / Reported / Inferred / Proposed / Unknown) stay as chips, because they are a taxonomy the
reader has to learn and recognise at a glance. Every other status — excerpt verification, output origin, decision
state, version state — becomes typographic: a marker glyph and a word, in the metadata line, in the ink palette.
Colour returns only for pass/fail. Status is never conveyed by colour alone; each state carries a glyph and a word,
so it survives colour-blindness and greyscale printing.

**4. Documents read like documents.**
Deliverables get a serif column at a proper measure (~68 characters), larger type and real paragraph rhythm,
visually distinct from the operational screens. The thing people spend ten minutes reading should not be set like a
settings form.

## Type

Self-hosted IBM Plex, so the app looks right offline and owes nothing to a CDN:

| Role | Face | Why |
|---|---|---|
| Interface | IBM Plex Sans Variable | Engineered and institutional without being cold; not a system default |
| Data, ids, hashes, excerpts | IBM Plex Mono | Already the convention in the app; now from the same family |
| Document reading | IBM Plex Serif | Gives deliverables their own register |

One family in three voices keeps the identity coherent while letting a document look unlike a table.

## Colour

Warm paper rather than blue-grey, ink rather than black, and a full dark theme built from the same tokens.

| Token | Light | Dark | Used for |
|---|---|---|---|
| `--paper` | `#faf8f5` | `#17161a` | Page |
| `--surface` | `#ffffff` | `#1e1d22` | Objects you can act on |
| `--rule` | `#e3ded5` | `#302e35` | Hairlines, section separators |
| `--ink` / `--ink-2` / `--ink-3` | `#1b1a17` / `#4e4a43` / `#7b756b` | `#ece9e4` / `#b3ada4` / `#857f76` | Text, three levels |
| `--attention` | `#9a6b12` | `#e0a944` | *This needs you* — and nothing else |
| `--ok` / `--alert` | `#2c6e4a` / `#a32f26` | `#74c79b` / `#e8847a` | Check and verification outcomes only |

## Scales

Type: 12 / 13 / 15 / 17 / 21 / 28 / 36, with tightened tracking above 21.
Space: 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64. Numerals are tabular everywhere a number can change.

## What this does to each screen

**Overview.**

- The demo-mode banner and the project header merge into one status strip, so the page starts with the project
  rather than with an apology.
- **What needs you** becomes the hero: the recommended next action and the items awaiting a decision, in the only
  accented block on the page, at the top.
- The four stats become a single readout strip — hairline-separated, mono, tabular — instead of four cards competing
  with everything else.
- The project record is set as a proper definition list in the reading face, two columns, no box.
- Agent permissions move to a quiet reference section at the foot, where reference material belongs.

**Findings.** Fifty-nine bordered cards became fifty-nine ruled entries, which reads as a document rather than a
wall. The claim label stays a chip; excerpt verification and every flag became a glyph and a word. The counts move to
a readout, and the filters into a toolbar set apart from the list.

**Deliverable detail.** A serif reading column at a 68-character measure, with versions, cited evidence, provenance
and the section schema in the margin beside it rather than stacked underneath.

**Evidence, Workflows, Runs, Decisions, Projects.** Panels became typographic sections throughout. Processing status,
run and stage status, and output origin are all states now, not chips. A decision card stays a box, because it is a
discrete object with actions on it.

**Empty states.** They say what is absent, why that is expected, and what would change it — this application says
"nothing here yet" often and on purpose.

**The static export.** `export/reviewflow.html` carries the same direction: the same tokens, the same readout,
entries and states, and the deliverable in the same serif column. It is one self-contained file, so the three
typefaces are embedded as base64 latin subsets — about 130 KB, taking the page from 62 KB to 197 KB. It opens from a
filesystem with no server and no network, which is the point: it is what someone sees without installing anything.
