import Anthropic from '@anthropic-ai/sdk';
import type { Provider, ProviderRequest, ProviderResponse } from './types';
import { ProviderError } from './types';

/**
 * Live provider adapter, written against the current Anthropic TypeScript SDK
 * (`@anthropic-ai/sdk`, `client.messages.create`).
 *
 * Deliberate choices:
 * - The model id comes from configuration (PMW_MODEL), never hardcoded here.
 * - Structured output is requested in the prompt and validated with Zod by the
 *   orchestrator, which already retries with the validation errors fed back. That keeps
 *   one validation path for live, recorded and fixture output.
 * - Thinking is left at the model default (adaptive on current models); effort is only
 *   sent when PMW_EFFORT is configured, so this adapter does not impose a cost profile.
 * - The API key is read by the SDK from the environment. It is never logged, stored or
 *   exported, and never written into a run record.
 */
export class AnthropicProvider implements Provider {
  readonly id = 'anthropic';
  readonly defaultOrigin = 'live' as const;
  readonly model: string;
  readonly maxTokens: number;
  private readonly client: Anthropic;
  private readonly effort: string | null;

  constructor(model: string, maxTokens: number, client?: Anthropic) {
    this.model = model;
    this.maxTokens = maxTokens;
    this.client = client ?? new Anthropic();
    const effort = process.env['PMW_EFFORT']?.trim();
    this.effort = effort && ['low', 'medium', 'high', 'xhigh', 'max'].includes(effort) ? effort : null;
  }

  async complete(request: ProviderRequest): Promise<ProviderResponse> {
    try {
      const response = await this.client.messages.create(
        buildMessageRequest(request, {
          model: this.model,
          maxTokens: request.maxTokens || this.maxTokens,
          effort: this.effort,
        }) as unknown as Anthropic.MessageCreateParamsNonStreaming,
      );

      if (response.stop_reason === 'refusal') {
        const details = (response as { stop_details?: { category?: string | null; explanation?: string } })
          .stop_details;
        throw new ProviderError(
          `The provider declined this request${details?.category ? ` (${details.category})` : ''}. Nothing was produced for this stage.`,
          false,
        );
      }

      const text = response.content
        .filter((block): block is Anthropic.TextBlock => block.type === 'text')
        .map((block) => block.text)
        .join('\n')
        .trim();

      if (text === '') {
        throw new ProviderError('The provider returned no text content for this stage.', true);
      }

      return {
        text,
        origin: 'live',
        usage: {
          inputTokens: response.usage.input_tokens ?? null,
          outputTokens: response.usage.output_tokens ?? null,
          model: response.model ?? this.model,
          provider: 'anthropic',
          cacheReadInputTokens: readCacheField(response.usage, 'cache_read_input_tokens'),
          cacheWriteInputTokens: readCacheField(response.usage, 'cache_creation_input_tokens'),
        },
        note:
          response.stop_reason === 'max_tokens'
            ? 'The reply hit the output token limit and may be truncated. Raise PMW_MAX_OUTPUT_TOKENS if this recurs.'
            : null,
      };
    } catch (error) {
      throw toProviderError(error);
    }
  }
}

function readCacheField(usage: unknown, field: string): number | null {
  const value = (usage as Record<string, unknown>)[field];
  return typeof value === 'number' ? value : null;
}

/** Caching matches on prefix, and the API accepts at most four breakpoints per request. */
export const MAX_CACHE_BREAKPOINTS = 4;

interface TextBlock {
  type: 'text';
  text: string;
  cache_control?: { type: 'ephemeral' };
}

/**
 * Turn the stage's prompt blocks into API content, marking the cache breakpoints. The
 * blocks are ordered stable-first, so the shared rules, the project record and the
 * evidence form a prefix every stage of a run shares; marking the end of each stable block
 * lets the API reuse it instead of re-reading it on every call.
 */
export function buildMessageRequest(
  request: ProviderRequest,
  options: { model: string; maxTokens: number; effort?: string | null },
): Record<string, unknown> {
  const all = [...request.blocks.system, ...request.blocks.user].filter((b) => b.text.trim() !== '');
  // Defensive: keep the last breakpoints if a prompt ever declares more than the API takes.
  const cacheableCount = all.filter((b) => b.cacheable).length;
  // When there are more than the API allows, the earliest (shortest) prefixes are dropped.
  let skip = Math.max(0, cacheableCount - MAX_CACHE_BREAKPOINTS);

  const toBlock = (block: { text: string; cacheable: boolean }): TextBlock => {
    if (!block.cacheable) return { type: 'text', text: block.text };
    if (skip > 0) {
      skip -= 1;
      return { type: 'text', text: block.text };
    }
    return { type: 'text', text: block.text, cache_control: { type: 'ephemeral' } };
  };

  const system = request.blocks.system.filter((b) => b.text.trim() !== '').map(toBlock);
  const content = request.blocks.user.filter((b) => b.text.trim() !== '').map(toBlock);

  return {
    model: options.model,
    max_tokens: options.maxTokens,
    system,
    messages: [{ role: 'user', content }],
    ...(options.effort ? { output_config: { effort: options.effort } } : {}),
  };
}

/** Typed SDK errors, most specific first, mapped to retryable or not. */
export function toProviderError(error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;
  if (error instanceof Anthropic.AuthenticationError) {
    return new ProviderError(
      'The provider rejected the API key. Check ANTHROPIC_API_KEY, or unset it to run in demo mode.',
      false,
    );
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return new ProviderError('The API key is not permitted to use this model.', false);
  }
  if (error instanceof Anthropic.NotFoundError) {
    return new ProviderError(
      'The configured model was not found. Check PMW_MODEL against the models your account can use.',
      false,
    );
  }
  if (error instanceof Anthropic.BadRequestError) {
    return new ProviderError(`The provider rejected the request: ${error.message}`, false);
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new ProviderError('Rate limited by the provider. The run will retry within its attempt budget.', true);
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new ProviderError('Could not reach the provider. Check the network and retry the run.', true);
  }
  if (error instanceof Anthropic.APIError) {
    const retryable = typeof error.status === 'number' ? error.status >= 500 || error.status === 408 || error.status === 409 : true;
    return new ProviderError(`Provider error ${error.status ?? ''}: ${error.message}`.trim(), retryable);
  }
  return new ProviderError(error instanceof Error ? error.message : 'the provider call failed', true);
}
