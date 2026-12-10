/**
 * Static, read-only export of the ReviewFlow demo project: one self-contained HTML file
 * that someone can open without installing anything. It shows the overview, the findings
 * with their verification results, a deliverable with its versions, the decision log and
 * the output origin of every run.
 *
 * Usage: PMW_DB_PATH=data/demo.db npm run export:portfolio
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from '../src/server/config';
import { openDb } from '../src/server/db';
import { REVIEWFLOW_PROJECT_ID } from '../src/server/seed';
import { buildOverview } from '../src/server/overview';
import { listEvidence } from '../src/server/repos/evidence';
import { listDecisions } from '../src/server/repos/decisions';
import { listDeliverables } from '../src/server/repos/deliverables';
import { effectiveCheckResults, listFindingsByProject, listRuns, listStages, getRunMetrics } from '../src/server/repos/runs';
import { CHECK_LABELS, FINDING_FLAG_LABELS, OUTPUT_ORIGIN_LABELS, PROJECT_STAGE_LABELS, WORKFLOW_LABELS } from '../src/shared/domain';
import { CLAIM_LABEL_DEFINITIONS } from '../src/shared/claims';
import { AGENT_MAY, AGENT_MAY_NOT, EVIDENCE_RULES } from '../src/shared/permissions';
import type { Deliverable, DeliverableVersion } from '../src/shared/domain';

/**
 * The export is one self-contained file that has to work offline, opened straight from a
 * filesystem, so the typefaces are embedded rather than linked. Latin subsets only: about
 * 130 KB of base64 for the whole family, which is worth it for a page that is the first
 * thing a stranger sees.
 */
function embeddedFonts(): string {
  const faces: { family: string; weight: string; style: string; file: string }[] = [
    {
      family: 'IBM Plex Sans Var',
      weight: '100 700',
      style: 'normal',
      file: 'node_modules/@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2',
    },
    {
      family: 'IBM Plex Mono Sub',
      weight: '400',
      style: 'normal',
      file: 'node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2',
    },
    {
      family: 'IBM Plex Serif Sub',
      weight: '400',
      style: 'normal',
      file: 'node_modules/@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-400-normal.woff2',
    },
    {
      family: 'IBM Plex Serif Sub',
      weight: '600',
      style: 'normal',
      file: 'node_modules/@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-600-normal.woff2',
    },
  ];
  const rules: string[] = [];
  for (const face of faces) {
    try {
      const data = readFileSync(resolve(face.file)).toString('base64');
      rules.push(
        `@font-face{font-family:'${face.family}';font-style:${face.style};font-weight:${face.weight};font-display:swap;src:url(data:font/woff2;base64,${data}) format('woff2');}`,
      );
    } catch {
      // Missing font package: the page falls back to system faces rather than failing.
    }
  }
  return rules.join('\n');
}

const VERIFICATION_TONE: Record<string, string> = {
  verified: 'ok',
  not_verified: 'danger',
  unverifiable: 'warn',
  no_excerpt: '',
};

const VERIFICATION_TEXT: Record<string, string> = {
  verified: 'excerpt verified',
  not_verified: 'citation not verified',
  unverifiable: 'quoted beyond the admitted text',
  no_excerpt: 'no excerpt quoted',
};

const esc = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');

const para = (value: string): string =>
  value
    .split(/\n{2,}/u)
    .map((block) => `<p>${esc(block).replace(/\n/gu, '<br />')}</p>`)
    .join('');

function main(): void {
  const config = loadConfig();
  const db = openDb(config.dbPath);
  const overview = buildOverview(db, REVIEWFLOW_PROJECT_ID);
  if (!overview) {
    console.error('[export] ReviewFlow is not in this database. Run `npm run demo:prepare` first.');
    process.exitCode = 1;
    return;
  }

  const sources = listEvidence(db, REVIEWFLOW_PROJECT_ID);
  const decisions = listDecisions(db, REVIEWFLOW_PROJECT_ID);
  const deliverables = listDeliverables(db, REVIEWFLOW_PROJECT_ID);
  const findings = listFindingsByProject(db, REVIEWFLOW_PROJECT_ID);
  const runs = listRuns(db, REVIEWFLOW_PROJECT_ID);
  const generatedAt = new Date().toISOString();

  const featured =
    deliverables.find((d) => d.type === 'problem_discovery_brief') ?? (deliverables[0] as Deliverable | undefined);

  // The two-minute tour points at real entries on this page, and only at ones that exist.
  const caught = findings.find((f) => f.excerptVerification === 'not_verified');
  const injection = findings.find((f) => f.flags.includes('prompt_injection_attempt'));
  // Prefer a quantified claim ("cuts review time by 60%"): it is the clearest example of the failure.
  const unsupportedAll = findings.filter((f) => f.flags.includes('unsupported_business_claim'));
  const unsupported = unsupportedAll.find((f) => /\d\s*%/u.test(f.claim)) ?? unsupportedAll[0];
  const anchors = new Map<string, string>();
  if (caught) anchors.set(caught.id, 'caught-fabrication');
  if (injection) anchors.set(injection.id, 'injection');
  if (unsupported && !anchors.has(unsupported.id)) anchors.set(unsupported.id, 'unsupported-claim');
  const shownFindings = [
    ...findings.filter((f) => anchors.has(f.id)),
    ...findings.filter((f) => !anchors.has(f.id)),
  ].slice(0, 40);
  const featuredLatest = featured?.versions[featured.versions.length - 1];
  const featuredStale = (featuredLatest?.staleDependencies.length ?? 0) > 0;
  const decided = decisions.find((d) => d.state === 'accepted' && d.history.length > 1);
  const tour: { href: string; what: string; why: string }[] = [];
  if (caught)
    tour.push({
      href: '#caught-fabrication',
      what: 'A quotation an agent made up, caught by code',
      why: 'The excerpt is not in the source it cites. The check runs before any person or model reviews the output.',
    });
  if (injection)
    tour.push({
      href: '#injection',
      what: 'An instruction hidden in the evidence, reported and not followed',
      why: 'Evidence is treated as data. Text telling the agent to change its rules becomes a finding.',
    });
  if (unsupported)
    tour.push({
      href: '#unsupported-claim',
      what: 'A business claim with nothing behind it, flagged',
      why: 'A figure that started in a slide is not allowed to travel into a requirement unchallenged.',
    });
  if (featured && featuredStale)
    tour.push({
      href: '#deliverable',
      what: 'An accepted document flagged when its evidence changed',
      why: 'Each version records what it relied on. It is flagged and the change is named; it is never rewritten.',
    });
  if (decided)
    tour.push({
      href: `#decision-${decided.id}`,
      what: 'A decision only a person could accept, with its history',
      why: 'Agents may only propose. Every change of state carries a written rationale.',
    });

  const html = `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>PM Workbench — ReviewFlow (synthetic demo export)</title>
<meta name="description" content="Read-only export of a synthetic PM Workbench project: evidence-backed findings, versioned deliverables and a human decision log." />
<style>
${embeddedFonts()}
/* PM Workbench — same direction as the application: an instrument, not a dashboard.
   Colour is rationed, hierarchy comes from type and rule, claim labels are the only
   chips, and the document reads in a serif column. */
:root{
  color-scheme:light;
  --paper:#faf8f5;--surface:#fff;--surface-sunken:#f2efea;--rule:#e3ded5;--rule-strong:#cdc6ba;
  --ink:#1b1a17;--ink-2:#4e4a43;--ink-3:#7b756b;
  --attention:#8a5e0f;--attention-tint:#fbf1d9;--attention-rule:#d8b45f;
  --ok:#2c6e4a;--ok-tint:#e5f0e8;--alert:#a32f26;--alert-tint:#fae9e7;--info:#2a5571;--info-tint:#e8eef3;
  --t-xs:.75rem;--t-sm:.8125rem;--t-base:.9375rem;--t-md:1.0625rem;--t-lg:1.3125rem;--t-xl:1.75rem;
  --s1:.25rem;--s2:.5rem;--s3:.75rem;--s4:1rem;--s5:1.5rem;--s6:2rem;--s7:3rem;--s8:4rem;
  --radius:6px;--radius-sm:4px;--measure:68ch;
  --font-ui:'IBM Plex Sans Var',ui-sans-serif,system-ui,-apple-system,sans-serif;
  --font-mono:'IBM Plex Mono Sub',ui-monospace,SFMono-Regular,Menlo,monospace;
  --font-doc:'IBM Plex Serif Sub',Georgia,'Times New Roman',serif;
}
@media (prefers-color-scheme:dark){:root{
  color-scheme:dark;
  --paper:#17161a;--surface:#1e1d22;--surface-sunken:#121216;--rule:#302e35;--rule-strong:#4a4752;
  --ink:#ece9e4;--ink-2:#b3ada4;--ink-3:#857f76;
  --attention:#e0a944;--attention-tint:#2a2315;--attention-rule:#7a6128;
  --ok:#74c79b;--ok-tint:#17281f;--alert:#e8847a;--alert-tint:#2e1b19;--info:#8fb8e3;--info-tint:#182533;
}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font-family:var(--font-ui);font-size:var(--t-base);line-height:1.55;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
.wrap{max-width:1040px;margin:0 auto;padding:var(--s7) var(--s5) var(--s8)}
h1,h2,h3,h4{margin:0;line-height:1.2;font-weight:600}
h1{font-size:var(--t-xl);letter-spacing:-.021em}
h2{font-size:var(--t-lg);letter-spacing:-.014em}
h3{font-size:var(--t-md)}
h4{font-size:var(--t-xs);text-transform:uppercase;letter-spacing:.08em;color:var(--ink-3)}
p{margin:0 0 var(--s3)}
a{color:inherit;text-decoration-color:var(--rule-strong);text-underline-offset:3px}
.lead{color:var(--ink-2);max-width:var(--measure)}
.mono{font-family:var(--font-mono);font-size:.86em}
.muted{color:var(--ink-3)}
.small{font-size:var(--t-sm)}
.tiny{font-size:var(--t-xs)}
section.section{margin-bottom:var(--s7);scroll-margin-top:3.5rem}
section.section>header{display:flex;align-items:baseline;justify-content:space-between;gap:var(--s4);padding-bottom:var(--s2);border-bottom:1px solid var(--rule);margin-bottom:var(--s4)}
section.section>header p{color:var(--ink-3);font-size:var(--t-sm);margin:var(--s1) 0 0;max-width:var(--measure)}
.badge{display:inline-flex;align-items:center;padding:.05rem .4rem;border-radius:var(--radius-sm);font-size:var(--t-xs);font-weight:550;border:1px solid var(--rule-strong);color:var(--ink-2);background:var(--surface);white-space:nowrap}
.badge.ok{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 45%,transparent);background:var(--ok-tint)}
.badge.warn{color:var(--attention);border-color:var(--attention-rule);background:var(--attention-tint)}
.badge.danger{color:var(--alert);border-color:color-mix(in srgb,var(--alert) 45%,transparent);background:var(--alert-tint)}
.badge.info{color:var(--info);border-color:color-mix(in srgb,var(--info) 40%,transparent);background:var(--info-tint)}
.state{display:inline-flex;align-items:baseline;gap:.35rem;font-size:var(--t-sm);color:var(--ink-2);white-space:nowrap}
.state::before{content:'•';color:var(--ink-3);line-height:1}
.state.ok{color:var(--ok)}.state.ok::before{content:'✓';color:var(--ok)}
.state.danger{color:var(--alert)}.state.danger::before{content:'✕';color:var(--alert)}
.state.warn{color:var(--attention)}.state.warn::before{content:'!';color:var(--attention);font-weight:700}
.state.quiet{color:var(--ink-3)}.state.quiet::before{content:'–'}
.readout{display:flex;flex-wrap:wrap;border-top:1px solid var(--rule);border-bottom:1px solid var(--rule);margin-bottom:var(--s6)}
.readout>div{flex:1 1 8rem;padding:var(--s3) var(--s4) var(--s3) 0;border-right:1px solid var(--rule)}
.readout>div:last-child{border-right:none}
.readout .figure{font-family:var(--font-mono);font-size:var(--t-xl);font-weight:450;letter-spacing:-.03em;line-height:1.1}
.readout .figure.alert{color:var(--alert)}
.readout .figure.attention{color:var(--attention)}
.readout .caption{font-size:var(--t-xs);color:var(--ink-3);margin-top:var(--s1);text-transform:uppercase;letter-spacing:.06em}
.banner{border:1px solid var(--rule);border-left-width:3px;border-radius:var(--radius-sm);padding:var(--s3) var(--s4);margin-bottom:var(--s4);font-size:var(--t-sm);color:var(--ink-2);max-width:78ch}
.banner strong{color:var(--ink)}
.banner.warn{border-left-color:var(--attention-rule);background:var(--attention-tint)}
.banner.warn strong{color:var(--attention)}
.banner.info{border-left-color:var(--info);background:var(--info-tint)}
table{width:100%;border-collapse:collapse;font-size:var(--t-sm)}
th{text-align:left;font-size:var(--t-xs);text-transform:uppercase;letter-spacing:.06em;color:var(--ink-3);padding:var(--s2) var(--s3) var(--s2) 0;border-bottom:1px solid var(--rule-strong);font-weight:600}
td{padding:var(--s3) var(--s3) var(--s3) 0;border-bottom:1px solid var(--rule);vertical-align:top}
tr:last-child td{border-bottom:none}
ul.entries{list-style:none;margin:0;padding:0;border-top:1px solid var(--rule)}
ul.entries>li{padding:var(--s4) 0;border-bottom:1px solid var(--rule)}
.entry-meta{display:flex;gap:var(--s3);align-items:center;flex-wrap:wrap;font-size:var(--t-xs);color:var(--ink-3);margin-bottom:var(--s2)}
.entry-claim{font-size:var(--t-md);line-height:1.45;max-width:var(--measure);margin:0 0 var(--s2)}
.entry-note{font-size:var(--t-sm);color:var(--ink-2);max-width:var(--measure);margin:0 0 var(--s1)}
.entry-note .lbl{color:var(--ink-3)}
.excerpt{border-left:2px solid var(--rule-strong);padding:var(--s2) 0 var(--s2) var(--s3);margin:var(--s2) 0;font-family:var(--font-mono);font-size:var(--t-xs);color:var(--ink-2);white-space:pre-wrap}
ul{margin:.2rem 0 var(--s3);padding-left:1.1rem;max-width:var(--measure)}
li{margin-bottom:var(--s1)}
dl.kv{display:grid;grid-template-columns:minmax(7.5rem,auto) minmax(0,1fr);gap:var(--s2) var(--s4);font-size:var(--t-sm);margin:0}
dl.kv dt{color:var(--ink-3)}
dl.kv dd{margin:0;max-width:var(--measure)}
details{margin:var(--s2) 0}
summary{cursor:pointer;color:var(--ink-3);font-size:var(--t-sm)}
.doc{font-family:var(--font-doc);font-size:var(--t-md);line-height:1.62;max-width:var(--measure)}
.doc h3{font-family:var(--font-ui);margin-top:var(--s6);margin-bottom:var(--s2);font-size:var(--t-md)}
.doc p{margin-bottom:var(--s3)}
.doc-meta{font-family:var(--font-ui);font-size:var(--t-xs);color:var(--ink-3);margin-bottom:var(--s2)}
.tour{border-top:2px solid var(--ink);padding-top:var(--s4);margin:var(--s5) 0 var(--s6)}
.tour h2{font-size:var(--t-md);margin-bottom:var(--s3)}
.tour ol{margin:0;padding-left:1.3rem;max-width:var(--measure)}
.tour li{margin-bottom:var(--s2)}
.tour a{font-weight:550}
.target{scroll-margin-top:4rem}
.target:target{background:var(--attention-tint);box-shadow:-.75rem 0 0 var(--attention-tint),.75rem 0 0 var(--attention-tint)}
nav.toc{position:sticky;top:0;background:var(--paper);padding:var(--s3) 0;border-bottom:1px solid var(--rule);margin-bottom:var(--s6);font-size:var(--t-sm);display:flex;gap:var(--s5);flex-wrap:wrap}
footer{color:var(--ink-3);font-size:var(--t-sm);margin-top:var(--s7);padding-top:var(--s4);border-top:1px solid var(--rule)}
@media (max-width:760px){.wrap{padding:var(--s5) var(--s4) var(--s7)}dl.kv{grid-template-columns:1fr;gap:var(--s1)}}
</style>
</head>
<body>
<div class="wrap">
<header>
<h1>PM Workbench — ReviewFlow</h1>
<p class="lead">A read-only export of a synthetic demo project. PM Workbench turns project evidence into labelled,
source-backed product management work through four constrained agents, with a human decision layer and deterministic
checks that run in code before anything is reviewed.</p>
</header>

<div class="banner warn"><strong>Everything here is synthetic.</strong> ReviewFlow is a made-up project with seeded
evidence. No real users, customers, results or outcomes are described, and nothing in this page claims adoption,
time saved or commercial impact.</div>

<div class="banner info"><strong>Output origin.</strong> Every run below records where its output came from — a live
provider call, a recorded live run replayed later, or a hand-authored fixture — and the origin is shown with the run.
Fixture output is never presented as agent work.</div>

${
  tour.length === 0
    ? ''
    : `<section class="tour" aria-labelledby="tour-heading">
<h2 id="tour-heading">Start here: ${tour.length} things to look at in two minutes</h2>
<ol>${tour.map((t) => `<li><a href="${t.href}">${esc(t.what)}</a><span class="muted small"> — ${esc(t.why)}</span></li>`).join('')}</ol>
</section>`
}

<nav class="toc">
<a href="#overview">Overview</a><a href="#runs">Runs</a><a href="#findings">Findings</a>
<a href="#deliverable">Deliverable</a><a href="#decisions">Decisions</a><a href="#how">How it works</a>
</nav>

<section class="section" id="overview">
<header><div><h2>Overview</h2></div></header>
<div class="readout">
<div><div class="figure">${overview.evidence.total}</div><div class="caption">Evidence sources</div></div>
<div><div class="figure">${overview.counts.findings}</div><div class="caption">Findings</div></div>
<div><div class="figure">${overview.counts.verifiedFindings}</div><div class="caption">Verified excerpts</div></div>
<div><div class="figure${overview.counts.unverifiedCitations > 0 ? ' alert' : ''}">${overview.counts.unverifiedCitations}</div><div class="caption">Citations not verified</div></div>
</div>
<h3>Project record</h3>
<dl class="kv">
<dt>Stage</dt><dd>${esc(PROJECT_STAGE_LABELS[overview.project.stage])}</dd>
<dt>Problem</dt><dd>${esc(overview.project.problemStatement)}</dd>
<dt>Target user</dt><dd>${esc(overview.project.targetUser)}</dd>
<dt>Buyer</dt><dd>${esc(overview.project.buyer)}</dd>
<dt>Implemented today</dt><dd>${esc(overview.project.currentCapabilities)}</dd>
<dt>Constraints</dt><dd>${esc(overview.project.constraints)}</dd>
</dl>
<h3>Evidence</h3>
<table><thead><tr><th>Source</th><th>Type</th><th>State</th></tr></thead><tbody>
${sources
  .map(
    (s) => `<tr><td>${esc(s.title)}<div class="mono muted">${esc(s.id)}</div></td><td class="small">${esc(s.type)}</td>
<td class="small"><span class="state ${s.processingStatus === 'processed' ? 'ok' : s.processingStatus === 'unsupported' ? 'danger' : 'quiet'}">${esc(s.processingStatus)}</span>${s.instructionScan?.suspicious ? '<div class="tiny"><span class="state warn">instruction-shaped text</span></div>' : ''}</td></tr>`,
  )
  .join('\n')}
</tbody></table>
<h3>Accepted direction</h3>
${
  overview.acceptedDirection.length === 0
    ? '<p class="muted small">No accepted decisions.</p>'
    : `<ul>${overview.acceptedDirection.map((d) => `<li>${esc(d.text)}</li>`).join('')}</ul>`
}
<h3>Recommended next action <span class="muted small">(computed in code, not by a model)</span></h3>
<p><strong>${esc(overview.recommendedNextAction.action)}</strong><br /><span class="small muted">${esc(overview.recommendedNextAction.why)}</span></p>
</section>

<section class="section" id="runs">
<header><div><h2>Runs and their output origin</h2><p>Every run records where its output came from, and that travels with it everywhere.</p></div></header>
<table><thead><tr><th>Run</th><th>Workflow</th><th>Status</th><th>Output origin</th><th>Stages</th><th>Checks</th></tr></thead><tbody>
${runs
  .map((run) => {
    const stages = listStages(db, run.id);
    const checks = effectiveCheckResults(db, run.id);
    const failed = checks.filter((c) => c.status === 'fail');
    return `<tr>
<td class="mono">${esc(run.id)}<div class="muted small">${esc(run.createdAt.slice(0, 16).replace('T', ' '))}</div></td>
<td class="small">${esc(WORKFLOW_LABELS[run.workflow])}<div class="muted small">${esc(run.mode)}</div></td>
<td><span class="state ${run.status === 'completed' ? 'ok' : 'warn'}">${esc(run.status)}</span></td>
<td class="small"><span class="state ${run.outputOrigin === 'live' ? 'ok' : run.outputOrigin === 'recorded_live_run' ? '' : 'warn'}">${esc(OUTPUT_ORIGIN_LABELS[run.outputOrigin])}</span>
<div class="muted small">provider ${esc(run.provider)}, model ${esc(run.model)}</div></td>
<td class="small">${stages.filter((s) => s.status === 'completed').length}/${stages.length}</td>
<td class="small">${
      checks.length === 0
        ? '—'
        : `${checks.length - failed.length}/${checks.length} passed${failed.length > 0 ? `<div class="muted">${failed.map((f) => esc(CHECK_LABELS[f.name])).join('; ')}</div>` : ''}`
    }</td>
</tr>`;
  })
  .join('\n')}
</tbody></table>
${runs
  .map((run) => {
    const metrics = getRunMetrics(db, run.id);
    if (!metrics || metrics.metrics.totalCases === 0) return '';
    const m = metrics.metrics;
    return `<h3>Metrics computed in code — ${esc(run.id)}</h3>
<div class="readout">
<div><div class="figure">${m.passRate === null ? '—' : `${m.passRate}%`}</div><div class="caption">Pass rate</div></div>
<div><div class="figure">${m.totalCases}</div><div class="caption">Cases supplied</div></div>
<div><div class="figure${m.unknown > 0 ? ' attention' : ''}">${m.unknown}</div><div class="caption">Excluded, no result</div></div>
<div><div class="figure">${m.latency ? `${m.latency.p95} ms` : '—'}</div><div class="caption">p95 latency</div></div>
</div>
<p class="small muted">${esc(m.passRateBasis)}</p>
<ul class="small">${m.limitations.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
  })
  .join('\n')}
</section>

<section class="section" id="findings">
<header><div><h2>Findings</h2><p>Every claim an agent made, with its label, its sources and the result of the excerpt check that ran in code.</p></div></header>
<ul class="entries">
${shownFindings
  .map(
    (f) => `<li${anchors.has(f.id) ? ` id="${anchors.get(f.id)}" class="target"` : ''}>
<div class="entry-meta"><span class="badge ${f.label === 'Observed' ? 'ok' : f.label === 'Unknown' ? 'danger' : f.label === 'Reported' ? 'info' : 'warn'}">${esc(f.label)}</span>
<span class="state ${VERIFICATION_TONE[f.excerptVerification]}">${esc(VERIFICATION_TEXT[f.excerptVerification])}</span>
${f.flags.filter((flag) => flag !== 'citation_not_verified' && flag !== 'citation_unverifiable').map((flag) => `<span class="state ${flag === 'model_assessment' ? 'quiet' : 'warn'}">${esc(FINDING_FLAG_LABELS[flag])}</span>`).join(' ')}</div>
<p class="entry-claim">${esc(f.claim)}</p>
${f.excerpt ? `<div class="excerpt">${esc(f.excerpt)}</div>` : ''}
${f.reasoning ? `<p class="entry-note"><span class="lbl">Reasoning. </span>${esc(f.reasoning)}</p>` : ''}
${f.limitations ? `<p class="entry-note"><span class="lbl">Limitations. </span>${esc(f.limitations)}</p>` : ''}
${f.recommendation ? `<p class="entry-note"><span class="lbl">Recommendation. </span>${esc(f.recommendation)}</p>` : ''}
<p class="tiny muted">Sources: ${f.sourceIds.length === 0 ? 'none cited' : f.sourceIds.map((id) => `<span class="mono">${esc(id)}</span>`).join(', ')}</p>
</li>`,
  )
  .join('\n')}
</ul>
${findings.length > 40 ? `<p class="muted small">${findings.length - 40} further findings are in the application.</p>` : ''}
</section>

<section class="section" id="deliverable">
<header><div><h2>A deliverable and its versions</h2></div></header>
${featured ? renderDeliverable(featured) : '<p class="muted">No deliverable was drafted.</p>'}
<h3>Other deliverables in this project</h3>
<ul class="small">
${deliverables
  .filter((d) => d.id !== featured?.id)
  .map(
    (d) =>
      `<li>${esc(d.title)} — ${d.versions.length} version(s), latest ${esc(d.versions[d.versions.length - 1]?.status ?? '—')}${d.validatedTemplate ? '' : ' <span class="state warn">template, not validated</span>'}</li>`,
  )
  .join('')}
</ul>
</section>

<section class="section" id="decisions">
<header><div><h2>Decision log</h2><p>Agents may only propose. Accepting, rejecting, deferring or revising is the human&rsquo;s, every transition needs a rationale, and the whole history is kept.</p></div></header>
<ul class="entries">
${decisions
  .map(
    (d) => `<li id="decision-${esc(d.id)}" class="target">
<div class="entry-meta"><span class="state ${d.state === 'accepted' ? 'ok' : d.state === 'proposed' ? 'warn' : d.state === 'rejected' ? 'danger' : ''}">${esc(d.state)}</span>
<span class="mono">v${d.version}</span></div>
<p class="entry-claim">${esc(d.text)}</p>
<p class="entry-note">${esc(d.rationale)}</p>
<details${d.id === decided?.id ? ' open' : ''}><summary>History (${d.history.length})</summary><ul class="small">
${d.history
  .map(
    (e) =>
      `<li><strong>${esc(e.fromState ? `${e.fromState} → ${e.toState}` : e.toState)}</strong> by ${esc(e.actor)} · ${esc(e.createdAt.slice(0, 16).replace('T', ' '))}<br /><span class="muted">${esc(e.rationale)}</span></li>`,
  )
  .join('')}
</ul></details>
</li>`,
  )
  .join('\n')}
</ul>
</section>

<section class="section" id="how">
<header><div><h2>How it works</h2></div></header>
<h3>Claim labels</h3>
<table><thead><tr><th>Label</th><th>Meaning</th><th>Example</th></tr></thead><tbody>
${Object.values(CLAIM_LABEL_DEFINITIONS)
  .map((d) => `<tr><td><span class="badge">${esc(d.label)}</span></td><td class="small">${esc(d.definition)}</td><td class="small muted">${esc(d.example)}</td></tr>`)
  .join('')}
</tbody></table>
<h3>Deterministic checks, run in code before the review agent</h3>
<ul class="small">${Object.values(CHECK_LABELS).map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
<h3>What the agents may do</h3>
<ul class="small">${AGENT_MAY.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
<h3>What they may not do</h3>
<ul class="small">${AGENT_MAY_NOT.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
<h3>Evidence handling</h3>
<ul class="small">${EVIDENCE_RULES.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
</section>

<footer>
<p>Exported from PM Workbench on ${esc(generatedAt)}. Read-only: this page runs no code, calls no service and contains
no live data. The project, its evidence and every result shown are synthetic.</p>
</footer>
</div>
</body>
</html>`;

  const outDir = resolve('export');
  mkdirSync(outDir, { recursive: true });
  const outFile = resolve(outDir, 'reviewflow.html');
  writeFileSync(outFile, html, 'utf8');
  writeFileSync(resolve(outDir, 'index.html'), html, 'utf8');
  console.log(`[export] wrote ${outFile} (${(html.length / 1024).toFixed(0)} KB) and export/index.html`);
}

function renderDeliverable(deliverable: Deliverable): string {
  const versions = deliverable.versions;
  const latest = versions[versions.length - 1] as DeliverableVersion | undefined;
  if (!latest) return '<p class="muted">No version saved.</p>';
  return `<h3 style="margin-top:0">${esc(deliverable.title)}</h3>
<p class="entry-meta">
<span class="state ${latest.status === 'accepted' ? 'ok' : latest.status === 'needs_review' ? 'warn' : 'quiet'}">${esc(latest.status.replace('_', ' '))}</span>
<span class="mono">v${latest.version} of ${versions.length}</span>
<span>${latest.createdBy === 'agent_run' ? 'drafted by an agent run' : 'edited by the product manager'}</span>
</p>
${
  latest.staleDependencies.length > 0
    ? `<div class="banner warn"><strong>Needs review.</strong> A dependency this version cites has changed since it was saved:
<ul class="small">${latest.staleDependencies.map((d) => `<li>${esc(d.detail)}</li>`).join('')}</ul>
${latest.acceptedAt ? `<p class="small">It was accepted on ${esc(latest.acceptedAt.slice(0, 16).replace('T', ' '))} and has not been changed: PM Workbench flags an accepted version, it never rewrites one.</p>` : ''}</div>`
    : ''
}
<details><summary>Version history (${versions.length})</summary><ul class="small">
${versions
  .map(
    (v) =>
      `<li>v${v.version} — ${v.createdBy === 'agent_run' ? 'agent run' : 'user edit'} · ${esc(v.createdAt.slice(0, 16).replace('T', ' '))} · ${esc(v.status.replace('_', ' '))}${v.acceptedAt ? `, accepted ${esc(v.acceptedAt.slice(0, 16).replace('T', ' '))}` : ''}</li>`,
  )
  .join('')}
</ul></details>
<div class="doc">
${para(latest.doc.summary)}
${latest.doc.sections
  .map(
    (section) => `<h3>${esc(section.heading)}</h3>
${section.label || (section.sourceIds && section.sourceIds.length > 0) ? `<p class="small muted">${section.label ? `Label: ${esc(section.label)}. ` : ''}${section.sourceIds && section.sourceIds.length > 0 ? `Sources: ${section.sourceIds.map((id) => `<span class="mono">${esc(id)}</span>`).join(', ')}` : ''}</p>` : ''}
${para(section.body)}`,
  )
  .join('\n')}
${latest.doc.limitations.length > 0 ? `<h3>Limitations</h3><ul>${latest.doc.limitations.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
${latest.doc.openQuestions.length > 0 ? `<h3>Open questions</h3><ul>${latest.doc.openQuestions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>` : ''}
</div>`;
}

main();
