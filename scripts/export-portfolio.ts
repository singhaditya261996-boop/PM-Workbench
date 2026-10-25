/**
 * Static, read-only export of the ReviewFlow demo project: one self-contained HTML file
 * that someone can open without installing anything. It shows the overview, the findings
 * with their verification results, a deliverable with its versions, the decision log and
 * the output origin of every run.
 *
 * Usage: PMW_DB_PATH=data/demo.db npm run export:portfolio
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from '../src/server/config';
import { openDb } from '../src/server/db';
import { REVIEWFLOW_PROJECT_ID } from '../src/server/seed';
import { buildOverview } from '../src/server/overview';
import { listEvidence } from '../src/server/repos/evidence';
import { listDecisions } from '../src/server/repos/decisions';
import { listDeliverables } from '../src/server/repos/deliverables';
import { effectiveCheckResults, listFindingsByProject, listRuns, listStages, getRunMetrics } from '../src/server/repos/runs';
import { CHECK_LABELS, FINDING_FLAG_LABELS, OUTPUT_ORIGIN_LABELS, WORKFLOW_LABELS } from '../src/shared/domain';
import { CLAIM_LABEL_DEFINITIONS } from '../src/shared/claims';
import { AGENT_MAY, AGENT_MAY_NOT, EVIDENCE_RULES } from '../src/shared/permissions';
import type { Deliverable, DeliverableVersion } from '../src/shared/domain';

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

  const html = `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>PM Workbench — ReviewFlow (synthetic demo export)</title>
<meta name="description" content="Read-only export of a synthetic PM Workbench project: evidence-backed findings, versioned deliverables and a human decision log." />
<style>
:root{color-scheme:light;--bg:#f6f7f9;--surface:#fff;--surface-2:#f1f3f6;--border:#d4d9e0;--text:#15191f;--text-2:#4a5260;--text-3:#6b7482;--accent:#1f3a5f;--ok:#1d6b45;--ok-soft:#e4f2ea;--warn:#8a5a00;--warn-soft:#fdf1dc;--danger:#a32020;--danger-soft:#fbe9e9;--info:#1f4e79;--info-soft:#e6eef6;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--bg:#14171c;--surface:#1b1f26;--surface-2:#22272f;--border:#333a45;--text:#e9ecf1;--text-2:#b3bbc7;--text-3:#8b94a2;--accent:#7aa7dc;--ok:#74d3a3;--ok-soft:#16281f;--warn:#e8b55f;--warn-soft:#2b2415;--danger:#f08a8a;--danger-soft:#2e1a1a;--info:#8fb8e3;--info-soft:#182533}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.wrap{max-width:1040px;margin:0 auto;padding:2rem 1.25rem 5rem}
h1{font-size:1.6rem;letter-spacing:-.02em;margin:0 0 .3rem}
h2{font-size:1.2rem;margin:2.5rem 0 .75rem;letter-spacing:-.01em}
h3{font-size:1rem;margin:1.25rem 0 .4rem}
p{margin:0 0 .7rem}
a{color:var(--info)}
section{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:1.1rem 1.25rem;margin-bottom:1rem}
.lead{color:var(--text-2);max-width:72ch}
.badge{display:inline-block;padding:.05rem .45rem;border-radius:999px;font-size:.75rem;font-weight:600;background:var(--surface-2);color:var(--text-2);border:1px solid var(--border);white-space:nowrap}
.badge.ok{background:var(--ok-soft);color:var(--ok)}.badge.warn{background:var(--warn-soft);color:var(--warn)}
.badge.danger{background:var(--danger-soft);color:var(--danger)}.badge.info{background:var(--info-soft);color:var(--info)}
.banner{border:1px solid var(--border);border-left-width:4px;border-radius:5px;padding:.65rem .85rem;margin-bottom:1rem;font-size:.9rem}
.banner.warn{border-left-color:var(--warn);background:var(--warn-soft);color:var(--warn)}
.banner.info{border-left-color:var(--info);background:var(--info-soft);color:var(--info)}
table{width:100%;border-collapse:collapse;font-size:.9rem}
th{text-align:left;font-size:.72rem;text-transform:uppercase;letter-spacing:.05em;color:var(--text-3);border-bottom:1px solid var(--border);padding:.4rem .5rem}
td{padding:.5rem;border-bottom:1px solid var(--border);vertical-align:top}
tr:last-child td{border-bottom:none}
.mono{font-family:var(--mono);font-size:.82em}
.muted{color:var(--text-3)}
.small{font-size:.85rem}
.excerpt{border-left:3px solid var(--border);background:var(--surface-2);padding:.35rem .6rem;font-family:var(--mono);font-size:.8rem;white-space:pre-wrap;margin:.35rem 0;border-radius:0 4px 4px 0}
ul{margin:.2rem 0 .7rem;padding-left:1.15rem}
li{margin-bottom:.25rem}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:.75rem}
.stat{background:var(--surface-2);border:1px solid var(--border);border-radius:6px;padding:.7rem .85rem}
.stat b{display:block;font-size:1.4rem;letter-spacing:-.02em}
.card{border:1px solid var(--border);border-radius:6px;padding:.7rem .85rem;margin-bottom:.6rem;background:var(--surface-2)}
details{margin:.3rem 0}
summary{cursor:pointer;color:var(--text-2);font-size:.85rem}
dl{display:grid;grid-template-columns:minmax(130px,auto) 1fr;gap:.3rem .9rem;margin:0;font-size:.9rem}
dt{color:var(--text-3)}dd{margin:0}
.doc h3{margin-top:1.1rem}
footer{color:var(--text-3);font-size:.82rem;margin-top:2rem}
nav.toc{position:sticky;top:0;background:var(--bg);padding:.6rem 0;border-bottom:1px solid var(--border);margin-bottom:1rem;font-size:.85rem}
nav.toc a{margin-right:1rem;white-space:nowrap}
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

<nav class="toc">
<a href="#overview">Overview</a><a href="#runs">Runs</a><a href="#findings">Findings</a>
<a href="#deliverable">Deliverable</a><a href="#decisions">Decisions</a><a href="#how">How it works</a>
</nav>

<section id="overview">
<h2 style="margin-top:0">Overview</h2>
<div class="grid">
<div class="stat"><b>${overview.evidence.total}</b><span class="muted small">evidence sources</span></div>
<div class="stat"><b>${overview.counts.findings}</b><span class="muted small">findings recorded</span></div>
<div class="stat"><b>${overview.counts.verifiedFindings}</b><span class="muted small">verified excerpts</span></div>
<div class="stat"><b>${overview.counts.unverifiedCitations}</b><span class="muted small">citations not verified</span></div>
</div>
<h3>Project record</h3>
<dl>
<dt>Stage</dt><dd>${esc(overview.project.stage)}</dd>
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
<td class="small">${esc(s.processingStatus)}${s.instructionScan?.suspicious ? ' <span class="badge danger">instruction-shaped text</span>' : ''}</td></tr>`,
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

<section id="runs">
<h2 style="margin-top:0">Runs and their output origin</h2>
<table><thead><tr><th>Run</th><th>Workflow</th><th>Status</th><th>Output origin</th><th>Stages</th><th>Checks</th></tr></thead><tbody>
${runs
  .map((run) => {
    const stages = listStages(db, run.id);
    const checks = effectiveCheckResults(db, run.id);
    const failed = checks.filter((c) => c.status === 'fail');
    return `<tr>
<td class="mono">${esc(run.id)}<div class="muted small">${esc(run.createdAt.slice(0, 16).replace('T', ' '))}</div></td>
<td class="small">${esc(WORKFLOW_LABELS[run.workflow])}<div class="muted small">${esc(run.mode)}</div></td>
<td><span class="badge ${run.status === 'completed' ? 'ok' : 'warn'}">${esc(run.status)}</span></td>
<td class="small"><span class="badge ${run.outputOrigin === 'live' ? 'ok' : run.outputOrigin === 'recorded_live_run' ? 'info' : 'warn'}">${esc(OUTPUT_ORIGIN_LABELS[run.outputOrigin])}</span>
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
<div class="grid">
<div class="stat"><b>${m.passRate === null ? '—' : `${m.passRate}%`}</b><span class="muted small">pass rate</span></div>
<div class="stat"><b>${m.totalCases}</b><span class="muted small">cases supplied</span></div>
<div class="stat"><b>${m.unknown}</b><span class="muted small">excluded, no result</span></div>
<div class="stat"><b>${m.latency ? `${m.latency.p95} ms` : '—'}</b><span class="muted small">p95 latency</span></div>
</div>
<p class="small muted">${esc(m.passRateBasis)}</p>
<ul class="small">${m.limitations.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
  })
  .join('\n')}
</section>

<section id="findings">
<h2 style="margin-top:0">Findings</h2>
<p class="lead small">Every claim carries a label describing the status of its truth, the sources it rests on, and the
result of an excerpt check that runs in code: each quotation must be an exact substring of the source it cites.</p>
${findings
  .slice(0, 40)
  .map(
    (f) => `<div class="card">
<div><span class="badge ${f.label === 'Observed' ? 'ok' : f.label === 'Unknown' ? 'danger' : f.label === 'Reported' ? 'info' : 'warn'}">${esc(f.label)}</span>
<span class="badge ${VERIFICATION_TONE[f.excerptVerification]}">${esc(VERIFICATION_TEXT[f.excerptVerification])}</span>
${f.flags.map((flag) => `<span class="badge warn">${esc(FINDING_FLAG_LABELS[flag])}</span>`).join(' ')}</div>
<p style="margin:.45rem 0 .3rem"><strong>${esc(f.claim)}</strong></p>
${f.excerpt ? `<div class="excerpt">${esc(f.excerpt)}</div>` : ''}
${f.reasoning ? `<p class="small"><span class="muted">Reasoning: </span>${esc(f.reasoning)}</p>` : ''}
${f.limitations ? `<p class="small"><span class="muted">Limitations: </span>${esc(f.limitations)}</p>` : ''}
${f.recommendation ? `<p class="small"><span class="muted">Recommendation: </span>${esc(f.recommendation)}</p>` : ''}
<p class="small muted">Sources: ${f.sourceIds.length === 0 ? 'none cited' : f.sourceIds.map((id) => `<span class="mono">${esc(id)}</span>`).join(', ')}</p>
</div>`,
  )
  .join('\n')}
${findings.length > 40 ? `<p class="muted small">${findings.length - 40} further findings are in the application.</p>` : ''}
</section>

<section id="deliverable">
<h2 style="margin-top:0">A deliverable and its versions</h2>
${featured ? renderDeliverable(featured) : '<p class="muted">No deliverable was drafted.</p>'}
<h3>Other deliverables in this project</h3>
<ul class="small">
${deliverables
  .filter((d) => d.id !== featured?.id)
  .map(
    (d) =>
      `<li>${esc(d.title)} — ${d.versions.length} version(s), latest ${esc(d.versions[d.versions.length - 1]?.status ?? '—')}${d.validatedTemplate ? '' : ' <span class="badge warn">template, not validated</span>'}</li>`,
  )
  .join('')}
</ul>
</section>

<section id="decisions">
<h2 style="margin-top:0">Decision log</h2>
<p class="lead small">Agents may only propose. Accepting, rejecting, deferring or revising is the human's, every
transition needs a rationale, and the whole history is kept.</p>
${decisions
  .map(
    (d) => `<div class="card">
<div><span class="badge ${d.state === 'accepted' ? 'ok' : d.state === 'proposed' ? 'warn' : d.state === 'rejected' ? 'danger' : 'info'}">${esc(d.state)}</span>
<span class="badge">v${d.version}</span></div>
<p style="margin:.4rem 0 .3rem"><strong>${esc(d.text)}</strong></p>
<p class="small muted">${esc(d.rationale)}</p>
<details><summary>History (${d.history.length})</summary><ul class="small">
${d.history
  .map(
    (e) =>
      `<li><strong>${esc(e.fromState ? `${e.fromState} → ${e.toState}` : e.toState)}</strong> by ${esc(e.actor)} · ${esc(e.createdAt.slice(0, 16).replace('T', ' '))}<br /><span class="muted">${esc(e.rationale)}</span></li>`,
  )
  .join('')}
</ul></details>
</div>`,
  )
  .join('\n')}
</section>

<section id="how">
<h2 style="margin-top:0">How it works</h2>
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
<p class="small">
<span class="badge ${latest.status === 'accepted' ? 'ok' : latest.status === 'needs_review' ? 'warn' : ''}">${esc(latest.status.replace('_', ' '))}</span>
<span class="badge">v${latest.version} of ${versions.length}</span>
<span class="badge">${latest.createdBy === 'agent_run' ? 'drafted by an agent run' : 'edited by the product manager'}</span>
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
