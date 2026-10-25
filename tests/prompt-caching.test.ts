import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app';
import { tempDbPath } from './helpers';
import { executeRun, startRun } from '../src/server/workflows/orchestrator';
import { listEvidence } from '../src/server/repos/evidence';
import { REVIEWFLOW_PROJECT_ID } from '../src/server/seed';
import { DemoProvider } from '../src/server/providers/demo';
import { buildMessageRequest, MAX_CACHE_BREAKPOINTS } from '../src/server/providers/anthropic';
import type { Provider, ProviderRequest, ProviderResponse } from '../src/server/providers/types';
import type { AppContext } from '../src/server/context';
import type { StagePrompt } from '../src/server/agents/prompts';
import type { WorkflowId } from '../src/shared/domain';

const cleanups: (() => void)[] = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function capturingApp(): { ctx: AppContext; seen: Map<string, StagePrompt> } {
  const temp = tempDbPath();
  const created = createApp({ config: { dbPath: temp.path, webDist: 'none' } });
  cleanups.push(() => {
    created.ctx.db.close();
    temp.cleanup();
  });
  const demo = new DemoProvider('cache-test');
  const seen = new Map<string, StagePrompt>();
  const provider: Provider = {
    id: 'capturing',
    defaultOrigin: 'fixture',
    model: 'cache-test',
    async complete(request: ProviderRequest): Promise<ProviderResponse> {
      seen.set(request.stageKey, request.blocks);
      return demo.complete(request);
    },
  };
  return { ctx: { ...created.ctx, provider }, seen };
}

async function run(ctx: AppContext, workflow: WorkflowId, deliverableTypes?: never[]): Promise<void> {
  const created = startRun(ctx, {
    projectId: REVIEWFLOW_PROJECT_ID,
    workflow,
    mode: workflow === 'plan_feature' ? 'plan_from_the_start' : 'extract_and_audit',
    sourceIds: listEvidence(ctx.db, REVIEWFLOW_PROJECT_ID).map((s) => s.id),
    featureIdea: 'Verify every quotation in a reviewer note against the source document.',
    intendedBehaviour: 'Quote only text that appears in the document.',
    ...(deliverableTypes ? { deliverableTypes } : {}),
  });
  await executeRun(ctx, created.id);
}

describe('prompt caching: the stable prefix', () => {
  it('is byte-identical across every model stage of a run', async () => {
    const { ctx, seen } = capturingApp();
    await run(ctx, 'audit_project');
    expect(seen.size).toBe(7);

    const prompts = [...seen.values()];
    const first = prompts[0] as StagePrompt;
    const systemText = first.system.map((b) => b.text).join('\n');
    const stableText = (first.user[0] as { text: string }).text;

    for (const prompt of prompts) {
      expect(prompt.system.map((b) => b.text).join('\n')).toBe(systemText);
      expect((prompt.user[0] as { text: string }).text).toBe(stableText);
      expect(prompt.system.every((b) => b.cacheable)).toBe(true);
      expect((prompt.user[0] as { cacheable: boolean }).cacheable).toBe(true);
    }

    // The block worth caching is the big one: project record plus all the evidence.
    expect(stableText).toContain('PROJECT RECORD');
    expect(stableText).toContain('<<<EVIDENCE src_rf_readme');
    expect(stableText.length).toBeGreaterThan(10_000);
  });

  it('puts everything stage-specific after the cache breakpoints', async () => {
    const { ctx, seen } = capturingApp();
    await run(ctx, 'audit_project');

    const discovery = seen.get('discovery') as StagePrompt;
    const review = seen.get('review') as StagePrompt;

    // The agent's own brief used to head the system prompt, which made the prefix differ
    // from the very first character and defeated caching entirely.
    const discoveryStable = discovery.user[0]?.text ?? '';
    expect(discoveryStable).not.toContain('You are the DISCOVERY AND RESEARCH AGENT');
    expect(discovery.system[0]?.text).not.toContain('You are the DISCOVERY AND RESEARCH AGENT');

    const discoveryTail = discovery.user.at(-1)?.text ?? '';
    expect(discoveryTail).toContain('You are the DISCOVERY AND RESEARCH AGENT');
    expect(discoveryTail).toContain('TASK:');
    expect(discoveryTail).toContain('OUTPUT FORMAT:');
    expect(discovery.user.at(-1)?.cacheable).toBe(false);

    expect(review.user.at(-1)?.text).toContain('You are the PRODUCT REVIEW AGENT');
    expect(review.user.at(-1)?.text).not.toContain('You are the DISCOVERY AND RESEARCH AGENT');
  });

  it('shares the earlier drafts across the deliverable stages', async () => {
    const { ctx, seen } = capturingApp();
    await run(ctx, 'audit_project');

    const deliverables = [...seen.entries()].filter(([key]) => key.startsWith('deliverable:'));
    expect(deliverables).toHaveLength(3);

    const [, firstPrompt] = deliverables[0] as [string, StagePrompt];
    const draftsBlock = firstPrompt.user[1] as { text: string; cacheable: boolean };
    expect(draftsBlock.text).toContain('DRAFT OUTPUTS FROM EARLIER STAGES');
    expect(draftsBlock.cacheable).toBe(true);
    expect(draftsBlock.text.length).toBeGreaterThan(20_000);

    for (const [, prompt] of deliverables) {
      expect((prompt.user[1] as { text: string }).text).toBe(draftsBlock.text);
    }
  });

  it('does not mark anything cacheable when only one model stage will run', async () => {
    const { ctx, seen } = capturingApp();
    await run(ctx, 'audit_project', [] as never[]);
    // Writing a cache costs more than reading it, so a prefix nothing will reuse is not written.
    const stages = [...seen.keys()];
    expect(stages.length).toBeGreaterThan(1);

    const { ctx: single, seen: singleSeen } = capturingApp();
    const created = startRun(single, {
      projectId: REVIEWFLOW_PROJECT_ID,
      workflow: 'audit_project',
      mode: 'extract_and_audit',
      sourceIds: ['src_rf_readme'],
      deliverableTypes: [],
    });
    // Leave a single model stage in the run.
    single.db
      .prepare("DELETE FROM stages WHERE run_id = ? AND stage_key NOT IN ('evidence_inventory', 'discovery')")
      .run(created.id);
    await executeRun(single, created.id);

    const prompt = singleSeen.get('discovery') as StagePrompt;
    expect([...prompt.system, ...prompt.user].some((b) => b.cacheable)).toBe(false);
  });
});

describe('prompt caching: what the adapter sends', () => {
  const request = (blocks: StagePrompt): ProviderRequest => ({
    stageKey: 'discovery',
    system: '',
    user: '',
    blocks,
    maxTokens: 4000,
    attempt: 1,
    projectId: 'prj_1',
    ctx: {} as ProviderRequest['ctx'],
  });

  it('marks exactly the cacheable blocks and leaves the rest alone', () => {
    const body = buildMessageRequest(
      request({
        system: [{ text: 'shared rules', cacheable: true }],
        user: [
          { text: 'project and evidence', cacheable: true },
          { text: 'earlier drafts', cacheable: true },
          { text: 'agent brief and task', cacheable: false },
        ],
      }),
      { model: 'claude-opus-5-5', maxTokens: 8000 },
    );

    const system = body['system'] as { text: string; cache_control?: unknown }[];
    const content = (body['messages'] as { content: { text: string; cache_control?: unknown }[] }[])[0]!.content;

    expect(system[0]?.cache_control).toEqual({ type: 'ephemeral' });
    expect(content[0]?.cache_control).toEqual({ type: 'ephemeral' });
    expect(content[1]?.cache_control).toEqual({ type: 'ephemeral' });
    expect(content[2]?.cache_control).toBeUndefined();
    expect(content.map((c) => c.text)).toEqual(['project and evidence', 'earlier drafts', 'agent brief and task']);
    expect(body['model']).toBe('claude-opus-5-5');
    expect(body['max_tokens']).toBe(8000);
    expect(body['output_config']).toBeUndefined();
  });

  it('drops empty blocks, which the API rejects', () => {
    const body = buildMessageRequest(
      request({
        system: [{ text: 'rules', cacheable: true }],
        user: [
          { text: 'kept', cacheable: true },
          { text: '   ', cacheable: true },
          { text: 'tail', cacheable: false },
        ],
      }),
      { model: 'm', maxTokens: 10 },
    );
    const content = (body['messages'] as { content: { text: string }[] }[])[0]!.content;
    expect(content.map((c) => c.text)).toEqual(['kept', 'tail']);
  });

  it('never exceeds the four breakpoints the API allows', () => {
    const body = buildMessageRequest(
      request({
        system: [{ text: 's', cacheable: true }],
        user: Array.from({ length: 6 }, (_, i) => ({ text: `block ${i}`, cacheable: true })),
      }),
      { model: 'm', maxTokens: 10 },
    );
    const system = body['system'] as { cache_control?: unknown }[];
    const content = (body['messages'] as { content: { cache_control?: unknown }[] }[])[0]!.content;
    const marked = [...system, ...content].filter((b) => b.cache_control !== undefined);
    expect(marked).toHaveLength(MAX_CACHE_BREAKPOINTS);
    // The later, longer prefixes are the ones kept.
    expect(content.at(-1)?.cache_control).toEqual({ type: 'ephemeral' });
  });

  it('passes the effort setting through when one is configured', () => {
    const body = buildMessageRequest(
      request({ system: [{ text: 's', cacheable: false }], user: [{ text: 'u', cacheable: false }] }),
      { model: 'm', maxTokens: 10, effort: 'high' },
    );
    expect(body['output_config']).toEqual({ effort: 'high' });
  });
});
