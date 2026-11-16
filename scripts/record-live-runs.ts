/**
 * Runs the three ReviewFlow workflows once against the configured provider and stores each
 * agent stage's raw reply as a recorded live run. Demo mode replays these in preference to
 * hand-authored fixtures, and the UI labels them "recorded live run" with the date and the
 * model configuration they were captured with.
 *
 * Usage: ANTHROPIC_API_KEY=... npm run record:runs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { loadConfig } from '../src/server/config';
import { openDb } from '../src/server/db';
import { seedReviewFlow, REVIEWFLOW_PROJECT_ID } from '../src/server/seed';
import { listEvidence } from '../src/server/repos/evidence';
import { executeRun, startRun } from '../src/server/workflows/orchestrator';
import { getRun, listStages } from '../src/server/repos/runs';
import { selectProvider } from '../src/server/providers';
import type { Provider, ProviderRequest, ProviderResponse } from '../src/server/providers/types';
import { recordedPath, type RecordedRunFile } from '../src/server/providers/fixtures';
import { DEMO_SCENARIOS } from '../src/shared/demo';
import type { WorkflowId } from '../src/shared/domain';
import type { AppContext } from '../src/server/context';

async function main(): Promise<void> {
  const config = loadConfig();
  if (!config.hasApiKey) {
    console.error(
      '[record] No ANTHROPIC_API_KEY is configured. Recording would replay fixtures, which would be dishonest: aborting.',
    );
    process.exitCode = 1;
    return;
  }

  const db = openDb(config.dbPath);
  seedReviewFlow(db, { maxSourceChars: config.budget.maxSourceChars });
  const live = await selectProvider(config);
  const written: string[] = [];

  const recorder: Provider = {
    id: `${live.id}-recording`,
    defaultOrigin: live.defaultOrigin,
    model: live.model,
    async complete(request: ProviderRequest): Promise<ProviderResponse> {
      const response = await live.complete(request);
      if (response.origin !== 'live') return response;
      const file: RecordedRunFile = {
        recordedAt: new Date().toISOString(),
        model: response.usage?.model ?? live.model,
        provider: live.id,
        workflow: request.ctx.workflow,
        projectId: request.projectId,
        stageKey: request.stageKey,
        text: response.text,
        usage: {
          inputTokens: response.usage?.inputTokens ?? null,
          outputTokens: response.usage?.outputTokens ?? null,
        },
      };
      const path = recordedPath(request.projectId, request.ctx.workflow, request.stageKey);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`, 'utf8');
      written.push(path);
      return response;
    },
  };

  const ctx: AppContext = { db, config, provider: recorder };
  const sourceIds = listEvidence(db, REVIEWFLOW_PROJECT_ID).map((s) => s.id);

  for (const workflow of ['audit_project', 'plan_feature', 'evaluate_ai'] as WorkflowId[]) {
    const scenario = DEMO_SCENARIOS[workflow];
    console.log(`[record] ${workflow}: ${scenario.label}`);
    const run = startRun(ctx, {
      projectId: REVIEWFLOW_PROJECT_ID,
      workflow,
      mode: workflow === 'plan_feature' ? 'plan_from_the_start' : 'extract_and_audit',
      sourceIds,
      question: scenario.question,
      constraints: scenario.constraints,
      featureIdea: scenario.featureIdea,
      intendedBehaviour: scenario.intendedBehaviour,
    });
    await executeRun(ctx, run.id);
    const finished = getRun(db, run.id);
    const stages = listStages(db, run.id);
    console.log(
      `[record]   ${finished?.status}: ${stages.filter((s) => s.status === 'completed').length}/${stages.length} stages`,
    );
    const usage = finished?.usage;
    if (usage) {
      // The measured counterpart to `npm run estimate`: what the provider says it cached.
      console.log(
        `[record]   tokens: ${usage.inputTokens ?? 0} uncached input, ${usage.cacheReadInputTokens ?? 0} read from cache, ${usage.cacheWriteInputTokens ?? 0} written to cache, ${usage.outputTokens ?? 0} output`,
      );
    }
    if (finished?.status !== 'completed') {
      console.error(`[record]   stopped: ${finished?.error ?? 'unknown error'}`);
    }
  }

  console.log(`[record] wrote ${written.length} recorded stage file(s):`);
  for (const path of written) console.log(`  ${path}`);
  console.log('[record] These replay in demo mode and are labelled "recorded live run" with their capture date.');
}

void main();
