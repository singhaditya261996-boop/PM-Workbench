import type { Provider, ProviderRequest, ProviderResponse } from './types';
import { composeFixture, fixturePath, readJsonFile, recordedPath, type RecordedRunFile } from './fixtures';

/**
 * The demo provider makes no network call. It replays, in order of preference:
 *   1. a recorded live run captured earlier by scripts/record-live-runs.ts  → origin recorded_live_run
 *   2. a hand-authored fixture for this project and workflow                → origin fixture
 *   3. a composed deterministic sample that states it is not agent work     → origin fixture
 * Fixture output is never presented as agent work: the origin travels with the stage.
 */
export class DemoProvider implements Provider {
  readonly id = 'demo';
  readonly defaultOrigin = 'fixture' as const;
  readonly model: string;

  constructor(model: string) {
    this.model = model;
  }

  async complete(request: ProviderRequest): Promise<ProviderResponse> {
    const workflow = request.ctx.workflow;
    const recorded = readJsonFile<RecordedRunFile>(recordedPath(request.projectId, workflow, request.stageKey));
    if (recorded && typeof recorded.text === 'string') {
      return {
        text: recorded.text,
        origin: 'recorded_live_run',
        usage: {
          inputTokens: recorded.usage?.inputTokens ?? null,
          outputTokens: recorded.usage?.outputTokens ?? null,
          model: recorded.model,
          provider: recorded.provider,
        },
        note: `Captured ${recorded.recordedAt} with ${recorded.model}. Replayed, not re-run.`,
      };
    }

    const fixture = readJsonFile<unknown>(fixturePath(request.projectId, workflow, request.stageKey));
    if (fixture !== null) {
      return {
        text: JSON.stringify(fixture),
        origin: 'fixture',
        usage: null,
        note: 'Hand-authored fixture for this demo project. Not agent work.',
      };
    }

    return {
      text: JSON.stringify(composeFixture(request.stageKey, request.ctx)),
      origin: 'fixture',
      usage: null,
      note: 'Composed deterministic sample: no fixture exists for this project and stage.',
    };
  }
}
