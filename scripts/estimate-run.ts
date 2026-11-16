/**
 * Estimates what a live run of each workflow would send, without a key and without
 * spending anything. It builds the real prompts for the ReviewFlow demo project, replays
 * the demo output to size the replies, and simulates the prompt cache.
 *
 * It prints token estimates, not prices: multiply by the current rates for the model you
 * configure. A price table baked in here would go stale and then mislead.
 *
 * Usage: npm run estimate
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/server/app';
import { executeRun, startRun } from '../src/server/workflows/orchestrator';
import { listEvidence } from '../src/server/repos/evidence';
import { REVIEWFLOW_PROJECT_ID } from '../src/server/seed';
import { DemoProvider } from '../src/server/providers/demo';
import type { Provider, ProviderRequest, ProviderResponse } from '../src/server/providers/types';
import { DEMO_SCENARIOS } from '../src/shared/demo';
import { WORKFLOW_LABELS, type WorkflowId } from '../src/shared/domain';
import { charsToTokens, simulatePrefixCache, type SimulatedCall } from '../src/shared/cacheSim';

async function main(): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'pmw-estimate-'));
  const { ctx } = createApp({ config: { dbPath: join(dir, 'estimate.db'), webDist: 'none' } });
  const demo = new DemoProvider('estimate');
  const fmt = (n: number): string => n.toLocaleString('en-GB').padStart(9);

  console.log('Estimated tokens for one live run of each workflow on the ReviewFlow demo project.');
  console.log('Estimate only: ~4 characters per token, reply sizes taken from the demo output.\n');

  let grandInput = 0;
  let grandRead = 0;
  let grandWrite = 0;
  let grandOutput = 0;

  for (const workflow of ['audit_project', 'plan_feature', 'evaluate_ai'] as WorkflowId[]) {
    const calls: SimulatedCall[] = [];
    const provider: Provider = {
      id: 'estimate',
      defaultOrigin: 'fixture',
      model: 'estimate',
      async complete(request: ProviderRequest): Promise<ProviderResponse> {
        const response = await demo.complete(request);
        calls.push({
          stageKey: request.stageKey,
          blocks: [...request.blocks.system, ...request.blocks.user],
          outputChars: response.text.length,
        });
        return response;
      },
    };
    const scenario = DEMO_SCENARIOS[workflow];
    const run = startRun(
      { ...ctx, provider },
      {
        projectId: REVIEWFLOW_PROJECT_ID,
        workflow,
        mode: workflow === 'plan_feature' ? 'plan_from_the_start' : 'extract_and_audit',
        sourceIds: listEvidence(ctx.db, REVIEWFLOW_PROJECT_ID).map((s) => s.id),
        question: scenario.question,
        constraints: scenario.constraints,
        featureIdea: scenario.featureIdea,
        intendedBehaviour: scenario.intendedBehaviour,
      },
    );
    await executeRun({ ...ctx, provider }, run.id);

    const sim = simulatePrefixCache(calls);
    const input = charsToTokens(sim.inputChars);
    const read = charsToTokens(sim.cacheReadChars);
    const write = charsToTokens(sim.cacheWriteChars);
    const fresh = charsToTokens(sim.uncachedChars);
    const output = charsToTokens(sim.outputChars);
    grandInput += input;
    grandRead += read;
    grandWrite += write;
    grandOutput += output;

    console.log(`${WORKFLOW_LABELS[workflow]}  (${sim.calls} model calls)`);
    console.log(`  input tokens          ${fmt(input)}`);
    console.log(`    read from cache     ${fmt(read)}   (${Math.round((read / input) * 100)}% of input, charged at the cache-read rate)`);
    console.log(`    written to cache    ${fmt(write)}   (charged at the cache-write rate)`);
    console.log(`    uncached            ${fmt(fresh)}`);
    console.log(`  output tokens         ${fmt(output)}\n`);
  }

  console.log('All three workflows');
  console.log(`  input tokens          ${fmt(grandInput)}   of which ${fmt(grandRead).trim()} read from cache, ${fmt(grandWrite).trim()} written`);
  console.log(`  output tokens         ${fmt(grandOutput)}`);
  console.log('\nA failed stage retries up to twice, so a bad run can cost up to three times a stage.');
  console.log('To run for real: set ANTHROPIC_API_KEY, then `npm run record:runs`. It prints the');
  console.log('cache counters the provider actually reports, to set beside this estimate.');

  ctx.db.close();
  rmSync(dir, { recursive: true, force: true });
}

void main();
