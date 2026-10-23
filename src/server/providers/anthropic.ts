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
      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: request.maxTokens || this.maxTokens,
        system: request.system,
        messages: [{ role: 'user', content: request.user }],
        ...(this.effort ? { output_config: { effort: this.effort } } : {}),
      } as Anthropic.MessageCreateParamsNonStreaming);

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
