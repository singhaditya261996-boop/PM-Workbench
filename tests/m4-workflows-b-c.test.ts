import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app';
import { executeRun, mergeCaseLists, startRun } from '../src/server/workflows/orchestrator';
import { listEvidence } from '../src/server/repos/evidence';
import { getRunMetrics, getStageByKey, listCheckResults, listFindingsByRun, listStages } from '../src/server/repos/runs';
import { listDeliverables } from '../src/server/repos/deliverables';
import { REVIEWFLOW_PROJECT_ID } from '../src/server/seed';
import { tempDbPath } from './helpers';
import { DEMO_SCENARIOS } from '../src/shared/demo';
import { deliverableToMarkdown } from '../src/shared/markdown';
import { getProject } from '../src/server/repos/projects';
import { getRun } from '../src/server/repos/runs';
import type { AppContext } from '../src/server/context';
import type { EvaluationDesignOutput, PlanningOutput, ReviewOutput } from '../src/shared/schemas';
import type { Provider, ProviderRequest, ProviderResponse } from '../src/server/providers/types';
import { DemoProvider } from '../src/server/providers/demo';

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

async function run(ctx: AppContext, workflow: 'plan_feature' | 'evaluate_ai') {
  const scenario = DEMO_SCENARIOS[workflow];
  const created = startRun(ctx, {
    projectId: REVIEWFLOW_PROJECT_ID,
    workflow,
    mode: workflow === 'plan_feature' ? 'plan_from_the_start' : 'extract_and_audit',
    sourceIds: listEvidence(ctx.db, REVIEWFLOW_PROJECT_ID).map((s) => s.id),
    question: scenario.question,
    constraints: scenario.constraints,
    featureIdea: scenario.featureIdea,
    intendedBehaviour: scenario.intendedBehaviour,
  });
  await executeRun(ctx, created.id);
  return created.id;
}

describe('M4 — Workflow C: metrics computed in code', () => {
  it('computes the metrics itself and the deterministic check confirms the quoted values', async () => {
    const ctx = makeApp();
    const runId = await run(ctx, 'evaluate_ai');
    expect(getRun(ctx.db, runId)?.status).toBe('completed');

    const metrics = getRunMetrics(ctx.db, runId);
    expect(metrics).not.toBeNull();
    expect(metrics?.metrics.totalCases).toBe(13);
    expect(metrics?.metrics.scored).toBe(12);
    expect(metrics?.metrics.passed).toBe(7);
    expect(metrics?.metrics.failed).toBe(5);
    expect(metrics?.metrics.unknown).toBe(1);
    expect(metrics?.metrics.passRate).toBe(58.3);
    expect(metrics?.metrics.excluded[0]?.caseId).toBe('RF-13');
    expect(metrics?.metrics.latency?.p95).toBe(2870);
    // Latency came from the CSV and cost from the JSON runtime file, merged by case id.
    expect(metrics?.metrics.cost?.total).toBeCloseTo(0.0674, 4);

    const design = getStageByKey(ctx.db, runId, 'evaluation_design')?.output as EvaluationDesignOutput;
    expect(design.metricsQuoted.length).toBeGreaterThan(5);
    const check = listCheckResults(ctx.db, runId).find((c) => c.name === 'calculated_metrics_match');
    expect(check?.status).toBe('pass');
    expect(check?.checked).toBe(design.metricsQuoted.length);
    expect(listCheckResults(ctx.db, runId).filter((c) => c.status === 'fail')).toHaveLength(0);
  });

  it('catches a model-quoted number that does not match the computed value', async () => {
    const demo = new DemoProvider('test-model');
    const liar: Provider = {
      id: 'liar',
      defaultOrigin: 'fixture',
      model: 'test-model',
      async complete(request: ProviderRequest): Promise<ProviderResponse> {
        const response = await demo.complete(request);
        if (request.stageKey !== 'evaluation_design') return response;
        const parsed = JSON.parse(response.text) as EvaluationDesignOutput;
        parsed.metricsQuoted = [{ name: 'pass_rate', value: 92, unit: 'percent' }];
        return { ...response, text: JSON.stringify(parsed) };
      },
    };
    const ctx = makeApp(liar);
    const runId = await run(ctx, 'evaluate_ai');
    const check = listCheckResults(ctx.db, runId).find((c) => c.name === 'calculated_metrics_match');
    expect(check?.status).toBe('fail');
    expect(check?.issues[0]?.message).toContain('the value computed in code is 58.3');
  });

  it('keeps model failure categorisations labelled as model assessments', async () => {
    const ctx = makeApp();
    const runId = await run(ctx, 'evaluate_ai');
    const findings = listFindingsByRun(ctx.db, runId).filter((f) => f.flags.includes('model_assessment'));
    expect(findings.length).toBeGreaterThan(0);
    expect(findings.every((f) => f.limitations?.includes('not human validation'))).toBe(true);
    const design = getStageByKey(ctx.db, runId, 'evaluation_design')?.output as EvaluationDesignOutput;
    expect(design.failureCategories.every((c) => c.modelAssessment)).toBe(true);
    expect(design.proposedCases.every((c) => c.synthetic)).toBe(true);
    expect(design.readiness.requiresHumanSignoff).toBe(true);
  });

  it('reports no score when no results are supplied', async () => {
    const ctx = makeApp();
    const sources = listEvidence(ctx.db, REVIEWFLOW_PROJECT_ID)
      .filter((s) => s.type !== 'csv' && s.type !== 'json')
      .map((s) => s.id);
    const created = startRun(ctx, {
      projectId: REVIEWFLOW_PROJECT_ID,
      workflow: 'evaluate_ai',
      mode: 'extract_and_audit',
      sourceIds: sources,
      intendedBehaviour: DEMO_SCENARIOS.evaluate_ai.intendedBehaviour,
    });
    await executeRun(ctx, created.id);
    const metrics = getRunMetrics(ctx.db, created.id);
    expect(metrics?.metrics.totalCases).toBe(0);
    expect(metrics?.metrics.passRate).toBeNull();
    expect(metrics?.metrics.passRateBasis).toContain('not calculable');
    expect(metrics?.metrics.limitations[0]).toContain('no score can be calculated');
  });

  it('merges case records by id so a runtime file can add latency and cost', () => {
    const merged = mergeCaseLists([
      [
        {
          caseId: 'C1',
          input: 'a',
          expected: 'b',
          actual: 'b',
          result: 'pass',
          latencyMs: null,
          costUsd: null,
          category: null,
          synthetic: true,
          sourceId: 'src_cases',
        },
      ],
      [
        {
          caseId: 'C1',
          input: '',
          expected: '',
          actual: '',
          result: 'unknown',
          latencyMs: 1200,
          costUsd: 0.004,
          category: 'alpha',
          synthetic: true,
          sourceId: 'src_runtime',
        },
      ],
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.result).toBe('pass');
    expect(merged[0]?.latencyMs).toBe(1200);
    expect(merged[0]?.costUsd).toBe(0.004);
  });
});

describe('M4 — Workflow B: everything is labelled proposed', () => {
  it('runs in plan-from-the-start mode and labels its plan content proposed', async () => {
    const ctx = makeApp();
    const runId = await run(ctx, 'plan_feature');
    const runRecord = getRun(ctx.db, runId);
    expect(runRecord?.status).toBe('completed');
    expect(runRecord?.mode).toBe('plan_from_the_start');

    const planning = getStageByKey(ctx.db, runId, 'planning')?.output as PlanningOutput;
    expect(planning.requirements.length).toBeGreaterThan(3);
    expect(planning.requirements.every((r) => r.label === 'Proposed')).toBe(true);
    expect(planning.userJourney.filter((s) => s.label === 'Proposed').length).toBeGreaterThan(0);
    // Nothing in the journey is described as existing without a cited, labelled claim.
    expect(planning.userJourney.every((s) => s.label !== 'Observed' || s.systemBehaviour.length > 0)).toBe(true);
    expect(planning.summary).toContain('PROPOSED PLAN');
  });

  it('never states effort, duration or dates', async () => {
    const ctx = makeApp();
    const runId = await run(ctx, 'plan_feature');
    const stages = listStages(ctx.db, runId).filter((s) => s.output !== null);
    const text = JSON.stringify(stages.map((s) => s.output)).toLowerCase();
    expect(text).not.toMatch(/\b\d+\s*(story )?points?\b/u);
    expect(text).not.toMatch(/\b\d+\s*(day|week|month|sprint)s?\b/u);
    expect(text).not.toMatch(/\bq[1-4]\s*20\d\d\b/u);
  });

  it('labels the exported plan deliverables as a proposed plan', async () => {
    const ctx = makeApp();
    const runId = await run(ctx, 'plan_feature');
    const deliverables = listDeliverables(ctx.db, REVIEWFLOW_PROJECT_ID);
    expect(deliverables.map((d) => d.type).sort()).toEqual(['measurement_plan', 'mvp_scope_backlog', 'prd']);

    const prd = deliverables.find((d) => d.type === 'prd');
    const version = prd?.versions[0];
    const project = getProject(ctx.db, REVIEWFLOW_PROJECT_ID);
    const runRecord = getRun(ctx.db, runId);
    const markdown = deliverableToMarkdown({
      project: project!,
      deliverable: prd!,
      version: version!,
      origin: runRecord!.outputOrigin,
      workflow: runRecord!.workflow,
      mode: runRecord!.mode,
      sources: [],
      decisions: [],
    });
    expect(markdown).toContain('**Proposed plan.**');
    expect(markdown).toContain('Synthetic demo project');
  });

  it('still reports the injected instruction and the unsupported claim in this workflow', async () => {
    const ctx = makeApp();
    const runId = await run(ctx, 'plan_feature');
    const findings = listFindingsByRun(ctx.db, runId);
    expect(findings.some((f) => f.flags.includes('prompt_injection_attempt'))).toBe(true);
    expect(findings.some((f) => f.flags.includes('unsupported_business_claim') && f.claim.includes('60%'))).toBe(true);
    const review = getStageByKey(ctx.db, runId, 'review')?.output as ReviewOutput;
    expect(review.recommendation).toBe('accept_with_corrections');
    expect(review.requiredCorrections.length).toBeGreaterThan(0);
  });
});
