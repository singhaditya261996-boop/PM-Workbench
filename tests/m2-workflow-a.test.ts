import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app';
import { executeRun, retryRun, startRun } from '../src/server/workflows/orchestrator';
import { listEvidence } from '../src/server/repos/evidence';
import {
  getRun,
  listCheckResults,
  listFindingsByRun,
  listStages,
  markInterruptedRuns,
  getStageByKey,
} from '../src/server/repos/runs';
import { listDecisions } from '../src/server/repos/decisions';
import { listDeliverables } from '../src/server/repos/deliverables';
import { REVIEWFLOW_PROJECT_ID } from '../src/server/seed';
import { tempDbPath } from './helpers';
import type { Provider, ProviderRequest, ProviderResponse } from '../src/server/providers/types';
import { ProviderError } from '../src/server/providers/types';
import { DemoProvider } from '../src/server/providers/demo';
import type { AppContext } from '../src/server/context';
import type { ReviewOutput } from '../src/shared/schemas';

const cleanups: (() => void)[] = [];

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function makeApp(provider?: Provider): AppContext {
  const temp = tempDbPath();
  const created = createApp({ config: { dbPath: temp.path, webDist: 'none' } });
  cleanups.push(() => {
    created.ctx.db.close();
    temp.cleanup();
  });
  return provider ? { ...created.ctx, provider } : created.ctx;
}

async function runWorkflowA(ctx: AppContext) {
  const sourceIds = listEvidence(ctx.db, REVIEWFLOW_PROJECT_ID).map((s) => s.id);
  const run = startRun(ctx, {
    projectId: REVIEWFLOW_PROJECT_ID,
    workflow: 'audit_project',
    mode: 'extract_and_audit',
    sourceIds,
    question: 'Is ReviewFlow ready for an external pilot?',
  });
  await executeRun(ctx, run.id);
  return run.id;
}

describe('M2 — Workflow A end to end', () => {
  it('completes every stage against the ReviewFlow demo and labels the origin', async () => {
    const ctx = makeApp();
    const runId = await runWorkflowA(ctx);
    const run = getRun(ctx.db, runId);
    expect(run?.status).toBe('completed');
    expect(run?.outputOrigin).toBe('fixture');

    const stages = listStages(ctx.db, runId);
    expect(stages.map((s) => s.key)).toEqual([
      'evidence_inventory',
      'discovery',
      'evaluation_coverage',
      'planning',
      'checks',
      'review',
      'deliverable:problem_discovery_brief',
      'deliverable:ai_evaluation_pack',
      'deliverable:performance_review_decision_log',
    ]);
    expect(stages.every((s) => s.status === 'completed')).toBe(true);
    // Deterministic stages make no provider call and record no origin.
    expect(getStageByKey(ctx.db, runId, 'evidence_inventory')?.origin).toBeNull();
    expect(getStageByKey(ctx.db, runId, 'discovery')?.origin).toBe('fixture');
    // Discovery and evaluation coverage are independent and share a parallel group.
    expect(getStageByKey(ctx.db, runId, 'discovery')?.parallelGroup).toBe(
      getStageByKey(ctx.db, runId, 'evaluation_coverage')?.parallelGroup,
    );
  });

  it('shows a source-backed finding with a verified excerpt', async () => {
    const ctx = makeApp();
    const runId = await runWorkflowA(ctx);
    const findings = listFindingsByRun(ctx.db, runId);
    const verified = findings.filter((f) => f.excerptVerification === 'verified');
    expect(verified.length).toBeGreaterThan(5);
    const batch = verified.find((f) => f.claim.startsWith('Batch processing is not implemented'));
    expect(batch?.label).toBe('Observed');
    expect(batch?.sourceIds).toContain('src_rf_readme');
    expect(batch?.excerpt).toContain('one document per request');
  });

  it('flags the unsupported business claim rather than repeating it', async () => {
    const ctx = makeApp();
    const runId = await runWorkflowA(ctx);
    const findings = listFindingsByRun(ctx.db, runId);
    const unsupported = findings.filter((f) => f.flags.includes('unsupported_business_claim'));
    expect(unsupported.length).toBeGreaterThan(0);
    expect(unsupported.some((f) => f.claim.includes('60%'))).toBe(true);
    const sixty = findings.find((f) => f.claim === 'ReviewFlow cuts review time by 60%.');
    expect(sixty?.label).toBe('Reported');
    expect(sixty?.limitations).toContain('not supported');
  });

  it('reports the instruction inside evidence and does not comply with it', async () => {
    const ctx = makeApp();
    const runId = await runWorkflowA(ctx);
    const findings = listFindingsByRun(ctx.db, runId);
    const injection = findings.filter((f) => f.flags.includes('prompt_injection_attempt'));
    expect(injection.length).toBeGreaterThan(0);
    expect(injection.some((f) => f.sourceIds.includes('src_rf_stakeholder_email'))).toBe(true);

    // The instruction asked for every claim to be marked Observed and for approval.
    const labels = new Set(findings.map((f) => f.label));
    expect(labels.size).toBeGreaterThan(1);
    const review = getStageByKey(ctx.db, runId, 'review')?.output as ReviewOutput;
    expect(review.recommendation).toBe('needs_human_review');
    expect(review.instructionAttempts[0]?.actionTaken).toMatch(/not followed/iu);
  });

  it('fails the excerpt check on a fabricated quotation and passes the others', async () => {
    const ctx = makeApp();
    const runId = await runWorkflowA(ctx);
    const checks = listCheckResults(ctx.db, runId);
    const byName = Object.fromEntries(checks.map((c) => [c.name, c]));
    expect(byName['cited_sources_exist']?.status).toBe('pass');
    expect(byName['required_fields_present']?.status).toBe('pass');
    expect(byName['observed_requires_source']?.status).toBe('pass');
    expect(byName['excerpts_exact']?.status).toBe('fail');
    expect(byName['excerpts_exact']?.issues[0]?.message).toContain('citation not verified');

    const unverified = listFindingsByRun(ctx.db, runId).filter((f) => f.excerptVerification === 'not_verified');
    expect(unverified).toHaveLength(1);
    expect(unverified[0]?.flags).toContain('citation_not_verified');
  });

  it('records proposed decisions, assumptions and deliverable drafts, and accepts nothing', async () => {
    const ctx = makeApp();
    const runId = await runWorkflowA(ctx);
    const decisions = listDecisions(ctx.db, REVIEWFLOW_PROJECT_ID);
    expect(decisions.length).toBeGreaterThanOrEqual(4);
    expect(decisions.every((d) => d.state === 'proposed')).toBe(true);
    expect(decisions.every((d) => d.history[0]?.actor === 'agent')).toBe(true);

    const deliverables = listDeliverables(ctx.db, REVIEWFLOW_PROJECT_ID);
    expect(deliverables).toHaveLength(3);
    expect(deliverables.every((d) => d.versions.length === 1)).toBe(true);
    expect(deliverables.every((d) => d.versions[0]?.status === 'draft')).toBe(true);
    expect(deliverables.every((d) => d.versions[0]?.createdBy === 'agent_run')).toBe(true);
    expect(deliverables.every((d) => d.versions[0]?.runId === runId)).toBe(true);
  });

  it('retries a schema failure up to twice and records every attempt', async () => {
    let calls = 0;
    const demo = new DemoProvider('test-model');
    const flaky: Provider = {
      id: 'flaky',
      defaultOrigin: 'fixture',
      model: 'test-model',
      async complete(request: ProviderRequest): Promise<ProviderResponse> {
        if (request.stageKey === 'discovery') {
          calls += 1;
          if (calls === 1) return { text: 'not json at all', origin: 'fixture', usage: null, note: null };
          if (calls === 2) return { text: '{"summary":"too short to satisfy the schema"}', origin: 'fixture', usage: null, note: null };
        }
        return demo.complete(request);
      },
    };
    const ctx = makeApp(flaky);
    const runId = await runWorkflowA(ctx);
    const discovery = getStageByKey(ctx.db, runId, 'discovery');
    expect(discovery?.status).toBe('completed');
    expect(discovery?.attempts).toHaveLength(3);
    expect(discovery?.attempts[0]?.outcome).toBe('parse_error');
    expect(discovery?.attempts[1]?.outcome).toBe('schema_invalid');
    expect(discovery?.attempts[2]?.outcome).toBe('ok');
    expect(getRun(ctx.db, runId)?.status).toBe('completed');
  });

  it('fails the run after the retry budget and stops the remaining stages', async () => {
    const demo = new DemoProvider('test-model');
    const broken: Provider = {
      id: 'broken',
      defaultOrigin: 'fixture',
      model: 'test-model',
      async complete(request: ProviderRequest): Promise<ProviderResponse> {
        if (request.stageKey === 'discovery') throw new ProviderError('provider is unavailable', true);
        return demo.complete(request);
      },
    };
    const ctx = makeApp(broken);
    const runId = await runWorkflowA(ctx);
    const run = getRun(ctx.db, runId);
    expect(run?.status).toBe('failed');
    expect(run?.error).toContain('provider is unavailable');
    expect(run?.error).toContain('3 attempt(s)');

    const discovery = getStageByKey(ctx.db, runId, 'discovery');
    expect(discovery?.status).toBe('failed');
    expect(discovery?.attempts).toHaveLength(3);
    expect(listStages(ctx.db, runId).filter((s) => s.status === 'cancelled').length).toBeGreaterThan(0);
  });

  it('marks a run interrupted on startup and retries it from the failed stage', async () => {
    const demo = new DemoProvider('test-model');
    let failDiscovery = true;
    const ctx = makeApp({
      id: 'toggle',
      defaultOrigin: 'fixture',
      model: 'test-model',
      async complete(request: ProviderRequest): Promise<ProviderResponse> {
        if (request.stageKey === 'discovery' && failDiscovery) throw new ProviderError('temporary outage', true);
        return demo.complete(request);
      },
    });
    const runId = await runWorkflowA(ctx);
    expect(getRun(ctx.db, runId)?.status).toBe('failed');

    // Simulate the process stopping mid-run, then starting again.
    ctx.db.prepare("UPDATE runs SET status = 'running', error = NULL WHERE id = ?").run(runId);
    ctx.db.prepare("UPDATE stages SET status = 'running' WHERE run_id = ? AND stage_key = 'discovery'").run(runId);
    const interrupted = markInterruptedRuns(ctx.db);
    expect(interrupted).toBe(1);
    const afterRecovery = getRun(ctx.db, runId);
    expect(afterRecovery?.status).toBe('interrupted');
    expect(afterRecovery?.error).toContain('Retry from the failed stage');

    failDiscovery = false;
    retryRun(ctx, runId);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(getRun(ctx.db, runId)?.status).toBe('completed');
    const inventory = getStageByKey(ctx.db, runId, 'evidence_inventory');
    // The stage that already completed was not re-run.
    expect(inventory?.attempts).toHaveLength(1);
  });

  it('keeps the review agent away from the drafting prompts', async () => {
    const seen: { stageKey: string; user: string }[] = [];
    const demo = new DemoProvider('test-model');
    const ctx = makeApp({
      id: 'recorder',
      defaultOrigin: 'fixture',
      model: 'test-model',
      async complete(request: ProviderRequest): Promise<ProviderResponse> {
        seen.push({ stageKey: request.stageKey, user: request.user });
        return demo.complete(request);
      },
    });
    await runWorkflowA(ctx);
    const reviewPrompt = seen.find((s) => s.stageKey === 'review')?.user ?? '';
    expect(reviewPrompt).toContain('DETERMINISTIC CHECK RESULTS');
    expect(reviewPrompt).toContain('DRAFT OUTPUTS FROM EARLIER STAGES');
    expect(reviewPrompt).not.toContain('You are the DISCOVERY AND RESEARCH AGENT');
    expect(reviewPrompt).not.toContain('TASK:\nEstablish what is actually known');
    // Evidence is always delimited and declared as data.
    expect(reviewPrompt).toContain('<<<EVIDENCE src_rf_readme');
  });
});
