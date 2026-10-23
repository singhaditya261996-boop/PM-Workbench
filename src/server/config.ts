import { DEFAULT_BUDGET, type BudgetConfig } from '../shared/budget';

/**
 * Documented defaults. Anything secret is read from the environment and never logged,
 * exported or written to the database.
 */
/** Verified against the current Anthropic model list; override with PMW_MODEL. */
export const DEFAULT_MODEL = 'claude-opus-5-5';
export const WORKFLOW_VERSION = '1.0.0';
export const PROMPT_VERSION = '1.0.0';

function intFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export interface AppConfig {
  port: number;
  dbPath: string;
  model: string;
  maxOutputTokens: number;
  budget: BudgetConfig;
  hasApiKey: boolean;
  webDist: string;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    port: intFromEnv('PORT', 5174),
    dbPath: process.env['PMW_DB_PATH'] ?? 'data/pm-workbench.db',
    model: process.env['PMW_MODEL'] ?? DEFAULT_MODEL,
    maxOutputTokens: intFromEnv('PMW_MAX_OUTPUT_TOKENS', 8000),
    budget: {
      maxSourceChars: intFromEnv('PMW_MAX_SOURCE_CHARS', DEFAULT_BUDGET.maxSourceChars),
      maxRunChars: intFromEnv('PMW_MAX_RUN_CHARS', DEFAULT_BUDGET.maxRunChars),
    },
    hasApiKey: Boolean(process.env['ANTHROPIC_API_KEY']?.trim()),
    webDist: 'dist/web',
    ...overrides,
  };
}

/** The mode shown in the UI. Demo mode never presents fixture output as agent work. */
export function appMode(config: AppConfig): 'demo' | 'live' {
  return config.hasApiKey ? 'live' : 'demo';
}
