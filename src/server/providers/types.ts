import type { OutputOrigin, UsageData } from '../../shared/domain';
import type { PromptContext } from '../agents/prompts';

export interface ProviderRequest {
  stageKey: string;
  system: string;
  user: string;
  maxTokens: number;
  attempt: number;
  /** Context is passed through so the demo provider can compose a deterministic sample. */
  ctx: PromptContext;
  projectId: string;
}

export interface ProviderResponse {
  text: string;
  origin: OutputOrigin;
  usage: UsageData | null;
  /** Shown in the UI next to the origin, for example the date a recorded run was captured. */
  note: string | null;
}

export interface Provider {
  readonly id: string;
  readonly defaultOrigin: OutputOrigin;
  readonly model: string;
  complete(request: ProviderRequest): Promise<ProviderResponse>;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}
