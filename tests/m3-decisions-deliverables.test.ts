import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startServer, waitForRun, type TestServer } from './helpers';
import { executeRun, startRun } from '../src/server/workflows/orchestrator';
import { listEvidence } from '../src/server/repos/evidence';
import { REVIEWFLOW_PROJECT_ID } from '../src/server/seed';
import type { Decision, Deliverable, DeliverableVersion, Overview } from '../src/web/types';
import type { DeliverableDoc } from '../src/shared/domain';

let server: TestServer;

beforeEach(async () => {
  server = await startServer();
  const ctx = server.ctx;
  const run = startRun(ctx, {
    projectId: REVIEWFLOW_PROJECT_ID,
    workflow: 'audit_project',
    mode: 'extract_and_audit',
    sourceIds: listEvidence(ctx.db, REVIEWFLOW_PROJECT_ID).map((s) => s.id),
  });
  await executeRun(ctx, run.id);
});

afterEach(async () => {
  await server.close();
});

const decisions = (): Promise<{ decisions: (Decision & { allowedTransitions: string[] })[] }> =>
  server.get(`/projects/${REVIEWFLOW_PROJECT_ID}/decisions`);

const deliverables = (): Promise<{ deliverables: Deliverable[] }> =>
  server.get(`/projects/${REVIEWFLOW_PROJECT_ID}/deliverables`);

describe('M3 — decisions', () => {
  it('accepts a proposed decision with a rationale and keeps the history', async () => {
    const before = await decisions();
    const target = before.decisions.find((d) => d.text.startsWith('Make quotation verification'));
    expect(target?.state).toBe('proposed');
    expect(target?.allowedTransitions).toEqual(['accepted', 'rejected', 'deferred', 'revised']);

    const result = await server.post<{ decision: Decision }>(`/decisions/${target?.id}/transition`, {
      to: 'accepted',
      rationale: 'The quotation gap makes every other output unsafe to rely on.',
    });
    expect(result.decision.state).toBe('accepted');
    expect(result.decision.history).toHaveLength(2);
    expect(result.decision.history[0]?.actor).toBe('agent');
    expect(result.decision.history[1]?.actor).toBe('user');
    expect(result.decision.history[1]?.fromState).toBe('proposed');
    expect(result.decision.history[1]?.rationale).toContain('unsafe to rely on');

    const overview = await server.get<Overview>(`/projects/${REVIEWFLOW_PROJECT_ID}/overview`);
    expect(overview.acceptedDirection.map((d) => d.id)).toContain(target?.id);
  });

  it('requires a rationale and refuses an impossible transition', async () => {
    const { decisions: all } = await decisions();
    const target = all[0] as Decision;
    await expect(
      server.post(`/decisions/${target.id}/transition`, { to: 'accepted', rationale: '' }),
    ).rejects.toThrow(/required/u);
    await expect(
      server.post(`/decisions/${target.id}/transition`, { to: 'proposed', rationale: 'no reason' }),
    ).rejects.toThrow(/already proposed/u);
    // A superseded decision is terminal.
    const revised = await server.post<{ decision: Decision }>(`/decisions/${target.id}/transition`, {
      to: 'revised',
      rationale: 'Narrowing the wording.',
    });
    expect(revised.decision.state).toBe('revised');
    await expect(
      server.post(`/decisions/${target.id}/transition`, { to: 'accepted', rationale: 'changed my mind' }),
    ).rejects.toThrow(/revised decision cannot move to accepted/u);
  });

  it('revising supersedes the decision and creates a linked proposed version', async () => {
    const { decisions: all } = await decisions();
    const target = all.find((d) => d.text.startsWith('Keep batch review out of scope')) as Decision;
    const result = await server.post<{ decision: Decision; revision: Decision }>(
      `/decisions/${target.id}/transition`,
      {
        to: 'revised',
        rationale: 'Narrowing it to correcting DR-14 only.',
        revisedText: 'Correct draft requirement DR-14 so it no longer claims batch review is implemented.',
      },
    );
    expect(result.decision.state).toBe('revised');
    expect(result.revision.state).toBe('proposed');
    expect(result.revision.version).toBe(2);
    expect(result.revision.parentId).toBe(target.id);

    const after = await decisions();
    const superseded = after.decisions.find((d) => d.id === target.id);
    expect(superseded?.allowedTransitions).toEqual([]);
  });
});

describe('M3 — deliverables', () => {
  it('saves a user edit as a new version without touching the original', async () => {
    const { deliverables: all } = await deliverables();
    const brief = all.find((d) => d.type === 'problem_discovery_brief') as Deliverable;
    const first = brief.versions[0] as DeliverableVersion;
    expect(first.createdBy).toBe('agent_run');

    const edited: DeliverableDoc = {
      ...first.doc,
      summary: `${first.doc.summary} Reviewed by the product manager.`,
    };
    const saved = await server.post<{ version: DeliverableVersion; deliverable: Deliverable }>(
      `/deliverables/${brief.id}/versions`,
      { doc: edited },
    );
    expect(saved.version.version).toBe(2);
    expect(saved.version.createdBy).toBe('user_edit');
    expect(saved.deliverable.versions).toHaveLength(2);
    expect(saved.deliverable.versions[0]?.doc.summary).toBe(first.doc.summary);
  });

  it('rejects an edit that breaks the document schema', async () => {
    const { deliverables: all } = await deliverables();
    const brief = all[0] as Deliverable;
    await expect(
      server.post(`/deliverables/${brief.id}/versions`, { doc: { title: 'x', sections: [] } }),
    ).rejects.toThrow(/not valid/u);
  });

  it('accepts a version only when a user asks, and records when', async () => {
    const { deliverables: all } = await deliverables();
    const brief = all.find((d) => d.type === 'problem_discovery_brief') as Deliverable;
    const version = brief.versions[0] as DeliverableVersion;
    expect(version.status).toBe('draft');
    const accepted = await server.post<{ version: DeliverableVersion }>(`/versions/${version.id}/accept`);
    expect(accepted.version.status).toBe('accepted');
    expect(accepted.version.acceptedAt).not.toBeNull();
  });

  it('marks an accepted version needs review when a cited source changes, without rewriting it', async () => {
    const { deliverables: all } = await deliverables();
    const brief = all.find((d) => d.type === 'problem_discovery_brief') as Deliverable;
    const version = brief.versions[0] as DeliverableVersion;
    expect(version.citedSourceIds).toContain('src_rf_readme');
    const accepted = await server.post<{ version: DeliverableVersion }>(`/versions/${version.id}/accept`);
    const originalSummary = accepted.version.doc.summary;

    const change = await server.put<{ versionsMarkedNeedsReview: { versionId: string }[] }>(
      '/evidence/src_rf_readme/content',
      { content: '# ReviewFlow (synthetic)\n\nRewritten README with different content.\n' },
    );
    expect(change.versionsMarkedNeedsReview.map((v) => v.versionId)).toContain(version.id);

    const after = await deliverables();
    const refreshed = after.deliverables
      .find((d) => d.id === brief.id)
      ?.versions.find((v) => v.id === version.id) as DeliverableVersion;
    expect(refreshed.status).toBe('needs_review');
    expect(refreshed.acceptedAt).not.toBeNull();
    expect(refreshed.doc.summary).toBe(originalSummary);
    const stale = refreshed.staleDependencies.find((d) => d.id === 'src_rf_readme');
    expect(stale?.kind).toBe('source_changed');
    expect(stale?.detail).toContain('changed after this version was saved');

    await expect(server.post(`/versions/${version.id}/accept`)).rejects.toThrow(/needs review/u);
  });

  it('marks a version needs review when a source it cites is removed', async () => {
    const { deliverables: all } = await deliverables();
    const brief = all.find((d) => d.type === 'problem_discovery_brief') as Deliverable;
    const version = brief.versions[0] as DeliverableVersion;
    const removal = await server.del<{ versionsMarkedNeedsReview: { versionId: string }[] }>(
      '/evidence/src_rf_one_pager',
    );
    expect(removal.versionsMarkedNeedsReview.map((v) => v.versionId)).toContain(version.id);
    const after = await deliverables();
    const refreshed = after.deliverables
      .find((d) => d.id === brief.id)
      ?.versions.find((v) => v.id === version.id) as DeliverableVersion;
    expect(refreshed.staleDependencies.some((d) => d.kind === 'source_removed')).toBe(true);
  });

  it('marks a version needs review when a cited decision changes state', async () => {
    const { decisions: allDecisions } = await decisions();
    const decision = allDecisions[0] as Decision;
    const { deliverables: all } = await deliverables();
    const brief = all.find((d) => d.type === 'problem_discovery_brief') as Deliverable;
    const base = brief.versions[0] as DeliverableVersion;

    const withDecision = await server.post<{ version: DeliverableVersion }>(
      `/deliverables/${brief.id}/versions`,
      { doc: { ...base.doc, citedDecisionIds: [decision.id] } },
    );
    expect(withDecision.version.dependencies.decisions[0]?.state).toBe('proposed');

    const transition = await server.post<{ versionsMarkedNeedsReview: { versionId: string }[] }>(
      `/decisions/${decision.id}/transition`,
      { to: 'accepted', rationale: 'Agreed at the review.' },
    );
    expect(transition.versionsMarkedNeedsReview.map((v) => v.versionId)).toContain(withDecision.version.id);

    const after = await deliverables();
    const refreshed = after.deliverables
      .find((d) => d.id === brief.id)
      ?.versions.find((v) => v.id === withDecision.version.id) as DeliverableVersion;
    expect(refreshed.status).toBe('needs_review');
    expect(refreshed.staleDependencies[0]?.kind).toBe('decision_state_changed');
    expect(refreshed.staleDependencies[0]?.detail).toContain('proposed to accepted');
  });

  it('exports Markdown carrying the version, origin, references and limitations', async () => {
    const { deliverables: all } = await deliverables();
    const brief = all.find((d) => d.type === 'problem_discovery_brief') as Deliverable;
    const version = brief.versions[0] as DeliverableVersion;
    const response = await server.raw(`/versions/${version.id}/export.md`);
    expect(response.headers.get('content-type')).toContain('text/markdown');
    expect(response.headers.get('content-disposition')).toContain('.md');
    const markdown = await response.text();
    expect(markdown).toContain('# Problem and discovery brief');
    expect(markdown).toContain('| Version | v1 |');
    expect(markdown).toContain('Fixture — hand-authored deterministic sample output');
    expect(markdown).toContain('Synthetic demo project');
    expect(markdown).toContain('## Limitations');
    expect(markdown).toContain('`src_rf_readme`');
    expect(markdown).toContain('Agent output is a draft until a human accepts a version');
  });

  it('marks template deliverable types as not validated', async () => {
    // The endpoint starts a background run, like every other run, and returns at once.
    const started = await server.post<{ run: { id: string; status: string } }>(
      `/projects/${REVIEWFLOW_PROJECT_ID}/deliverables`,
      { type: 'prioritised_roadmap' },
    );
    expect(await waitForRun(server, started.run.id)).toBe('completed');
    const created = await deliverables();
    const roadmap = created.deliverables.find((d) => d.type === 'prioritised_roadmap');
    expect(roadmap?.validatedTemplate).toBe(false);
    expect(roadmap?.versions).toHaveLength(1);
    const response = await server.raw(`/versions/${roadmap?.versions[0]?.id}/export.md`);
    const markdown = await response.text();
    expect(markdown).toContain('Template, not validated');
  });
});
