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
