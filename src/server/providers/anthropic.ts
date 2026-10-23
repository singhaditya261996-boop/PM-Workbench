import type { Provider, ProviderRequest, ProviderResponse } from './types';
import { ProviderError } from './types';

/**
 * Placeholder until milestone M5, where the adapter is written against the current
 * Anthropic SDK documentation. Until then a configured key still cannot produce a live
 * run, and the error says so rather than silently falling back to fixtures.
 */
export class AnthropicProvider implements Provider {
  readonly id = 'anthropic';
  readonly defaultOrigin = 'live' as const;
  readonly model: string;
  readonly maxTokens: number;

  constructor(model: string, maxTokens: number) {
    this.model = model;
    this.maxTokens = maxTokens;
  }

  async complete(_request: ProviderRequest): Promise<ProviderResponse> {
    throw new ProviderError('The live Anthropic adapter is not wired up in this build.', false);
  }
}
