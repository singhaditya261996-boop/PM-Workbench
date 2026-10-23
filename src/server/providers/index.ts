import type { AppConfig } from '../config';
import { DemoProvider } from './demo';
import type { Provider } from './types';

export type { Provider, ProviderRequest, ProviderResponse } from './types';
export { ProviderError } from './types';
export { DemoProvider } from './demo';

/**
 * Provider selection. With no API key the app runs in demo mode and never pretends
 * otherwise; the live adapter is wired in milestone M5.
 */
export async function selectProvider(config: AppConfig): Promise<Provider> {
  if (!config.hasApiKey) return new DemoProvider(config.model);
  const { AnthropicProvider } = await import('./anthropic');
  return new AnthropicProvider(config.model, config.maxOutputTokens);
}
