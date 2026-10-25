import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app';
import { tempDbPath } from './helpers';
import { executeRun, retryRun, startRun } from '../src/server/workflows/orchestrator';
import { listEvidence } from '../src/server/repos/evidence';
import { getRun, getRunMetrics, getStageByKey, listCheckResults } from '../src/server/repos/runs';
import { REVIEWFLOW_PROJECT_ID } from '../src/server/seed';
import { DemoProvider } from '../src/server/providers/demo';
import { ProviderError } from '../src/server/providers/types';
import type { Provider, ProviderRequest, ProviderResponse } from '../src/server/providers/types';
import type { AppContext } from '../src/server/context';
import { DEMO_SCENARIOS } from '../src/shared/demo';
import type { EvaluationDesignOutput } from '../src/shared/schemas';
import { listFindingsByRun } from '../src/server/repos/runs';
import { startServer, waitForRun } from './helpers';
import { verifyExcerpt } from '../src/shared/text';

const cleanups: (() => void)[] = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

interface Captured {
  stageKey: string;
  hasMetricsBlock: boolean;
  hasChecksHeader: boolean;
  checkRows: number;
}

/**
 * A provider that fails the named stages until `heal()` is called, and records what each
 * prompt actually contained.
 */
function failingProvider(failStages: Set<string>): {
  provider: Provider;
  captured: Captured[];
  heal: () => void;
} {
  const demo = new DemoProvider('regression-test');
  const captured: Captured[] = [];
  let failing = true;
  return {
    captured,
    heal: () => {
      failing = false;
    },
    provider: {
      id: 'regression-test',
      defaultOrigin: 'fixture',
      model: 'regression-test',
      async complete(request: ProviderRequest): Promise<ProviderResponse> {
        if (failing && failStages.has(request.stageKey)) {
          throw new ProviderError('transient outage', true);
        }
        captured.push({
          stageKey: request.stageKey,
          hasMetricsBlock: request.user.includes('METRICS COMPUTED IN CODE'),
          hasChecksHeader: request.user.includes('DETERMINISTIC CHECK RESULTS'),
          checkRows: (
            request.user.match(
              /^- (cited_sources_exist|excerpts_exact|required_fields_present|observed_requires_source|calculated_metrics_match):/gmu,
            ) ?? []
          ).length,
        });
        return demo.complete(request);
      },
    },
  };
}

function makeApp(provider: Provider): AppContext {
  const temp = tempDbPath();
  const created = createApp({ config: { dbPath: temp.path, webDist: 'none' } });
  cleanups.push(() => {
    created.ctx.db.close();
    temp.cleanup();
  });
  return { ...created.ctx, provider };
}

async function runEvaluateAi(ctx: AppContext): Promise<string> {
  const run = startRun(ctx, {
    projectId: REVIEWFLOW_PROJECT_ID,
    workflow: 'evaluate_ai',
    mode: 'extract_and_audit',
    sourceIds: listEvidence(ctx.db, REVIEWFLOW_PROJECT_ID).map((s) => s.id),
    intendedBehaviour: DEMO_SCENARIOS.evaluate_ai.intendedBehaviour,
  });
  await executeRun(ctx, run.id);
  return run.id;
}

describe('regression: a retry must not lose state an earlier execution computed', () => {
  it('gives a retried evaluation stage the metrics computed in code, and keeps the metrics check active', async () => {
    const { provider, captured, heal } = failingProvider(new Set(['evaluation_design']));
    const ctx = makeApp(provider);

    const runId = await runEvaluateAi(ctx);
    expect(getRun(ctx.db, runId)?.status).toBe('failed');
    // The deterministic metrics stage completed before the failure and was persisted.
    expect(getRunMetrics(ctx.db, runId)?.metrics.passRate).toBe(58.3);

    heal();
    retryRun(ctx, runId);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(getRun(ctx.db, runId)?.status).toBe('completed');

    // The retried stage must be told the authoritative numbers, not left to invent them.
    const design = captured.find((c) => c.stageKey === 'evaluation_design');
    expect(design?.hasMetricsBlock).toBe(true);

    // And the check that compares quoted numbers against computed ones must still run.
    const check = listCheckResults(ctx.db, runId).find((c) => c.name === 'calculated_metrics_match');
    const quoted = (getStageByKey(ctx.db, runId, 'evaluation_design')?.output as EvaluationDesignOutput)
      .metricsQuoted;
    expect(quoted.length).toBeGreaterThan(0);
    expect(check?.status).toBe('pass');
    expect(check?.checked).toBe(quoted.length);

    // Deliverables drafted after the retry get the computed metrics too.
    const pack = captured.find((c) => c.stageKey === 'deliverable:ai_evaluation_pack');
    expect(pack?.hasMetricsBlock).toBe(true);
  });

  it('gives a retried review stage the real check results rather than an empty block', async () => {
    const { provider, captured, heal } = failingProvider(new Set(['review']));
    const ctx = makeApp(provider);

    const runId = await runEvaluateAi(ctx);
    expect(getRun(ctx.db, runId)?.status).toBe('failed');
    // The checks stage completed, so retrying review alone will skip it.
    expect(getStageByKey(ctx.db, runId, 'checks')?.status).toBe('completed');
    expect(listCheckResults(ctx.db, runId)).toHaveLength(5);

    heal();
    retryRun(ctx, runId);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(getRun(ctx.db, runId)?.status).toBe('completed');

    const review = captured.filter((c) => c.stageKey === 'review').at(-1);
    expect(review?.hasChecksHeader).toBe(true);
    expect(review?.checkRows).toBe(5);
    expect(review?.hasMetricsBlock).toBe(true);
  });

  it('omits the check block entirely when there are no results, rather than showing an empty one', async () => {
    const { provider, captured } = failingProvider(new Set());
    const ctx = makeApp(provider);
    const run = startRun(ctx, {
      projectId: REVIEWFLOW_PROJECT_ID,
      workflow: 'evaluate_ai',
      mode: 'extract_and_audit',
      sourceIds: listEvidence(ctx.db, REVIEWFLOW_PROJECT_ID).map((s) => s.id),
      intendedBehaviour: DEMO_SCENARIOS.evaluate_ai.intendedBehaviour,
    });
    // Drop the checks stage, so review would otherwise be handed a header with no rows.
    ctx.db.prepare("DELETE FROM stages WHERE run_id = ? AND stage_key = 'checks'").run(run.id);
    await executeRun(ctx, run.id);

    const review = captured.find((c) => c.stageKey === 'review');
    expect(review?.hasChecksHeader).toBe(false);
    // The metrics are still supplied: they do not depend on the checks having run.
    expect(review?.hasMetricsBlock).toBe(true);
  });
});


/** Records the prompt each stage was given, without changing what it produces. */
function recordingProvider(
  transform?: (stageKey: string, text: string) => string,
): { provider: Provider; prompts: Map<string, string> } {
  const demo = new DemoProvider('regression-test');
  const prompts = new Map<string, string>();
  return {
    prompts,
    provider: {
      id: 'recording',
      defaultOrigin: 'fixture',
      model: 'regression-test',
      async complete(request: ProviderRequest): Promise<ProviderResponse> {
        prompts.set(request.stageKey, request.user);
        const response = await demo.complete(request);
        return transform ? { ...response, text: transform(request.stageKey, response.text) } : response;
      },
    },
  };
}

describe('regression: stage visibility follows the workflow, not just the stage name', () => {
  it('shows Workflow B\'s measurement stage the discovery and planning drafts', async () => {
    const { provider, prompts } = recordingProvider();
    const ctx = makeApp(provider);
    const run = startRun(ctx, {
      projectId: REVIEWFLOW_PROJECT_ID,
      workflow: 'plan_feature',
      mode: 'plan_from_the_start',
      sourceIds: listEvidence(ctx.db, REVIEWFLOW_PROJECT_ID).map((s) => s.id),
      featureIdea: DEMO_SCENARIOS.plan_feature.featureIdea,
    });
    await executeRun(ctx, run.id);

    const coverage = prompts.get('evaluation_coverage') ?? '';
    expect(coverage).toContain('--- Problem framing (discovery) ---');
    expect(coverage).toContain('--- Options, scope and requirements (planning) ---');
  });

  it('leaves Workflow A alone, where that stage runs in parallel with discovery', async () => {
    const { provider, prompts } = recordingProvider();
    const ctx = makeApp(provider);
    const run = startRun(ctx, {
      projectId: REVIEWFLOW_PROJECT_ID,
      workflow: 'audit_project',
      mode: 'extract_and_audit',
      sourceIds: listEvidence(ctx.db, REVIEWFLOW_PROJECT_ID).map((s) => s.id),
    });
    await executeRun(ctx, run.id);

    const coverage = prompts.get('evaluation_coverage') ?? '';
    expect(coverage).not.toContain('(discovery) ---');
    expect(coverage).not.toContain('(planning) ---');
  });
});

describe('regression: deliverable citations are checked too', () => {
  it('catches a source id a deliverable invented, in the pass that runs after drafting', async () => {
    // The model adds an id that is in no snapshot.
    const { provider, prompts } = recordingProvider((stageKey, text) => {
      if (!stageKey.startsWith('deliverable:')) return text;
      const doc = JSON.parse(text) as { citedSourceIds: string[] };
      doc.citedSourceIds = [...doc.citedSourceIds, 'src_invented_by_the_model'];
      return JSON.stringify(doc);
    });
    const ctx = makeApp(provider);
    const run = startRun(ctx, {
      projectId: REVIEWFLOW_PROJECT_ID,
      workflow: 'audit_project',
      mode: 'extract_and_audit',
      sourceIds: listEvidence(ctx.db, REVIEWFLOW_PROJECT_ID).map((s) => s.id),
    });
    await executeRun(ctx, run.id);
    expect(getRun(ctx.db, run.id)?.status).toBe('completed');

    // The first pass cannot see the deliverables: they do not exist yet.
    const pre = listCheckResults(ctx.db, run.id, 'pre_review').find((c) => c.name === 'cited_sources_exist');
    expect(pre?.status).toBe('pass');

    // The pass after drafting does, and names the invented id.
    const post = listCheckResults(ctx.db, run.id, 'post_deliverables').find((c) => c.name === 'cited_sources_exist');
    expect(post?.status).toBe('fail');
    expect(post?.issues.some((i) => i.message.includes('src_invented_by_the_model'))).toBe(true);
    expect(post?.checked).toBeGreaterThan(pre?.checked ?? 0);

    // The Review agent was given the first pass, and is not retrospectively credited with
    // knowing what the second found.
    const reviewPrompt = prompts.get('review') ?? '';
    expect(reviewPrompt).toContain('DETERMINISTIC CHECK RESULTS');
    expect(reviewPrompt).not.toContain('src_invented_by_the_model');
  });

  it('records only one pass when a run drafts no deliverables', async () => {
    const { provider } = recordingProvider();
    const ctx = makeApp(provider);
    const run = startRun(ctx, {
      projectId: REVIEWFLOW_PROJECT_ID,
      workflow: 'audit_project',
      mode: 'extract_and_audit',
      sourceIds: listEvidence(ctx.db, REVIEWFLOW_PROJECT_ID).map((s) => s.id),
      deliverableTypes: [],
    });
    await executeRun(ctx, run.id);
    expect(listCheckResults(ctx.db, run.id, 'post_deliverables')).toHaveLength(0);
    expect(listCheckResults(ctx.db, run.id, 'pre_review')).toHaveLength(5);
  });
});

describe('regression: an excerpt beyond the admitted text is unverifiable, not fabricated', () => {
  it('separates a budget artefact from an invented quotation in the same run', async () => {
    const temp = tempDbPath();
    // A per-run cap this small admits only the first source, and only in part.
    const created = createApp({
      config: { dbPath: temp.path, webDist: 'none', budget: { maxSourceChars: 24_000, maxRunChars: 300 } },
    });
    cleanups.push(() => {
      created.ctx.db.close();
      temp.cleanup();
    });
    const { provider } = recordingProvider();
    const ctx: AppContext = { ...created.ctx, provider };
    const run = startRun(ctx, {
      projectId: REVIEWFLOW_PROJECT_ID,
      workflow: 'audit_project',
      mode: 'extract_and_audit',
      sourceIds: listEvidence(ctx.db, REVIEWFLOW_PROJECT_ID).map((s) => s.id),
    });
    await executeRun(ctx, run.id);

    const findings = listFindingsByRun(ctx.db, run.id);

    // Quoted from the stored README, but past the point the run budget cut it.
    const beyondTheCut = findings.find((f) => f.claim.startsWith('Batch processing is not implemented'));
    expect(beyondTheCut?.excerptVerification).toBe('unverifiable');
    expect(beyondTheCut?.flags).toContain('citation_unverifiable');
    expect(beyondTheCut?.flags).not.toContain('citation_not_verified');
    expect(beyondTheCut?.excerptVerificationNote).toContain('context budget');

    // The fixture's deliberately invented quotation is in no part of the source at all.
    const invented = findings.find((f) => f.claim.startsWith('Batch upload of up to 50 contracts'));
    expect(invented?.excerptVerification).toBe('not_verified');
    expect(invented?.flags).toContain('citation_not_verified');

    // The check distinguishes them: one warning, one error.
    const check = listCheckResults(ctx.db, run.id, 'pre_review').find((c) => c.name === 'excerpts_exact');
    expect(check?.status).toBe('fail');
    const forBudget = check?.issues.find((i) => i.findingClaim?.startsWith('Batch processing is not implemented'));
    const forInvention = check?.issues.find((i) => i.findingClaim?.startsWith('Batch upload of up to 50'));
    expect(forBudget?.severity).toBe('warning');
    expect(forBudget?.message).toContain('beyond the portion admitted');
    expect(forInvention?.severity).toBe('error');
  });

  it('verifyExcerpt only reports unverifiable when the full source is supplied and differs', () => {
    const admitted = 'The upload endpoint accepts one document per request.';
    const full = `${admitted} Batch processing is not implemented anywhere in the pipeline.`;
    const beyond = 'Batch processing is not implemented anywhere';

    expect(verifyExcerpt(beyond, admitted).result).toBe('not_verified');
    expect(verifyExcerpt(beyond, admitted, { fullContent: full }).result).toBe('unverifiable');
    expect(verifyExcerpt(admitted, admitted, { fullContent: full }).result).toBe('verified');
    // Nothing invented is excused: absent from both is still not verified.
    expect(verifyExcerpt('A clause that appears in neither text', admitted, { fullContent: full }).result).toBe(
      'not_verified',
    );
  });
});

describe('regression: drafting one deliverable is a background run like any other', () => {
  it('returns a run id immediately and completes in the background', async () => {
    const server = await startServer();
    cleanups.push(() => {
      void server.close();
    });
    const started = await server.post<{ run: { id: string; status: string }; stages: { key: string }[] }>(
      `/projects/${REVIEWFLOW_PROJECT_ID}/deliverables`,
      { type: 'launch_adoption_plan' },
    );
    // The response carries the run, not a finished deliverable.
    expect(started.run.id).toMatch(/^run_/u);
    expect(started.stages.map((s) => s.key)).toEqual(['evidence_inventory', 'deliverable:launch_adoption_plan']);

    expect(await waitForRun(server, started.run.id)).toBe('completed');
    const after = await server.get<{ deliverables: { type: string }[] }>(
      `/projects/${REVIEWFLOW_PROJECT_ID}/deliverables`,
    );
    expect(after.deliverables.some((d) => d.type === 'launch_adoption_plan')).toBe(true);
  });
});
