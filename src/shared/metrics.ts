import type { ComputedMetrics, EvalCaseRecord, NumericSummary } from './domain';

/**
 * Every number PM Workbench reports about an evaluation is computed here, in code.
 * The model never calculates a metric; it may only categorise, and those categorisations
 * are labelled as model assessments.
 */

/* ------------------------------------------------------------------ parsing */

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] as string;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else if (ch === '\r') {
      // ignore
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const KEY_ALIASES: Record<keyof EvalCaseRecord | 'pass', string[]> = {
  caseId: ['case_id', 'caseid', 'id', 'case', 'test_id'],
  input: ['input', 'prompt', 'question', 'request'],
  expected: ['expected', 'expectation', 'expected_output', 'gold'],
  actual: ['actual', 'output', 'actual_output', 'response', 'recorded_output'],
  result: ['result', 'status', 'outcome', 'verdict'],
  pass: ['pass', 'passed', 'is_pass'],
  latencyMs: ['latency_ms', 'latency', 'latencyms', 'duration_ms', 'response_time_ms'],
  costUsd: ['cost_usd', 'cost', 'usd', 'cost_dollars'],
  category: ['category', 'failure_category', 'type', 'label'],
  synthetic: ['synthetic', 'is_synthetic'],
  sourceId: ['source_id'],
};

function normaliseKey(key: string): string {
  return key.trim().toLowerCase().replace(/[\s-]+/gu, '_');
}

function pick(record: Record<string, string>, field: keyof typeof KEY_ALIASES): string | undefined {
  for (const alias of KEY_ALIASES[field]) {
    const value = record[alias];
    if (value !== undefined && value !== '') return value;
  }
  return undefined;
}

function toNumber(value: string | undefined): number | null {
  if (value === undefined) return null;
  const cleaned = value.replace(/[^0-9eE+.\-]/gu, '');
  if (cleaned === '') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function toResult(record: Record<string, string>): 'pass' | 'fail' | 'unknown' {
  const explicit = pick(record, 'result');
  const passField = pick(record, 'pass');
  const raw = (explicit ?? passField ?? '').trim().toLowerCase();
  if (raw === '') return 'unknown';
  if (['pass', 'passed', 'true', '1', 'yes', 'ok', 'success'].includes(raw)) return 'pass';
  if (['fail', 'failed', 'false', '0', 'no', 'error'].includes(raw)) return 'fail';
  if (['unknown', 'n/a', 'na', 'not_run', 'skipped', 'pending'].includes(raw)) return 'unknown';
  return 'unknown';
}

function toBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const raw = value.trim().toLowerCase();
  if (['true', '1', 'yes', 'y'].includes(raw)) return true;
  if (['false', '0', 'no', 'n'].includes(raw)) return false;
  return fallback;
}

export interface ParsedCases {
  cases: EvalCaseRecord[];
  problems: string[];
}

function recordsToCases(
  records: Record<string, string>[],
  sourceId: string,
  defaultSynthetic: boolean,
): ParsedCases {
  const cases: EvalCaseRecord[] = [];
  const problems: string[] = [];
  records.forEach((record, index) => {
    const caseId = pick(record, 'caseId') ?? `row-${index + 1}`;
    const result = toResult(record);
    if (result === 'unknown' && pick(record, 'result') === undefined && pick(record, 'pass') === undefined) {
      problems.push(`Case ${caseId}: no result column found, counted as unknown and excluded from the pass rate.`);
    }
    cases.push({
      caseId,
      input: pick(record, 'input') ?? '',
      expected: pick(record, 'expected') ?? '',
      actual: pick(record, 'actual') ?? '',
      result,
      latencyMs: toNumber(pick(record, 'latencyMs')),
      costUsd: toNumber(pick(record, 'costUsd')),
      category: pick(record, 'category') ?? null,
      synthetic: toBool(pick(record, 'synthetic'), defaultSynthetic),
      sourceId,
    });
  });
  return { cases, problems };
}

export function parseCasesFromCsv(text: string, sourceId: string, defaultSynthetic: boolean): ParsedCases {
  const rows = parseCsv(text);
  const header = rows[0];
  if (!header) return { cases: [], problems: ['The CSV source is empty.'] };
  const keys = header.map(normaliseKey);
  const records = rows.slice(1).map((row) => {
    const record: Record<string, string> = {};
    keys.forEach((key, i) => {
      record[key] = (row[i] ?? '').trim();
    });
    return record;
  });
  return recordsToCases(records, sourceId, defaultSynthetic);
}

export function parseCasesFromJson(text: string, sourceId: string, defaultSynthetic: boolean): ParsedCases {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { cases: [], problems: [`The JSON source could not be parsed: ${(error as Error).message}`] };
  }
  const list = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { cases?: unknown[] }).cases)
      ? ((parsed as { cases: unknown[] }).cases)
      : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { results?: unknown[] }).results)
        ? ((parsed as { results: unknown[] }).results)
        : null;
  if (!list) {
    return { cases: [], problems: ['The JSON source is not an array of cases and has no "cases" or "results" array.'] };
  }
  const records = list.map((item) => {
    const record: Record<string, string> = {};
    if (typeof item === 'object' && item !== null) {
      for (const [key, value] of Object.entries(item as Record<string, unknown>)) {
        if (value === null || value === undefined) continue;
        record[normaliseKey(key)] = typeof value === 'object' ? JSON.stringify(value) : String(value);
      }
    }
    return record;
  });
  return recordsToCases(records, sourceId, defaultSynthetic);
}

/* -------------------------------------------------------------- computation */

export function summarise(values: number[], unit: string): NumericSummary | null {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const n = clean.length;
  const total = clean.reduce((a, b) => a + b, 0);
  const at = (q: number): number => {
    const idx = Math.min(n - 1, Math.max(0, Math.ceil(q * n) - 1));
    return clean[idx] as number;
  };
  const median =
    n % 2 === 1
      ? (clean[(n - 1) / 2] as number)
      : ((clean[n / 2 - 1] as number) + (clean[n / 2] as number)) / 2;
  // Small-magnitude values (costs in dollars) need more decimal places than latencies.
  const dp = (clean[n - 1] as number) < 1 ? 5 : 2;
  return {
    n,
    min: clean[0] as number,
    max: clean[n - 1] as number,
    mean: round(total / n, dp),
    median: round(median, dp),
    p95: at(0.95),
    total: round(total, dp + 2),
    unit,
  };
}

function round(value: number, dp: number): number {
  const f = 10 ** dp;
  return Math.round(value * f) / f;
}

export function computeMetrics(cases: EvalCaseRecord[]): ComputedMetrics {
  const scoredCases = cases.filter((c) => c.result !== 'unknown');
  const passed = cases.filter((c) => c.result === 'pass').length;
  const failed = cases.filter((c) => c.result === 'fail').length;
  const unknown = cases.filter((c) => c.result === 'unknown').length;
  const excluded = cases
    .filter((c) => c.result === 'unknown')
    .map((c) => ({ caseId: c.caseId, reason: 'no recorded pass/fail result' }));

  const categories = new Map<string, { total: number; passed: number; failed: number }>();
  for (const c of cases) {
    const key = c.category && c.category.trim() !== '' ? c.category.trim() : 'uncategorised';
    const bucket = categories.get(key) ?? { total: 0, passed: 0, failed: 0 };
    bucket.total += 1;
    if (c.result === 'pass') bucket.passed += 1;
    if (c.result === 'fail') bucket.failed += 1;
    categories.set(key, bucket);
  }

  const limitations: string[] = [];
  if (cases.length === 0) {
    limitations.push('No evaluation cases with recorded results were supplied, so no score can be calculated.');
  }
  if (unknown > 0) {
    limitations.push(
      `${unknown} of ${cases.length} cases have no recorded result and are excluded from the pass rate.`,
    );
  }
  const syntheticCaseCount = cases.filter((c) => c.synthetic).length;
  if (syntheticCaseCount > 0) {
    limitations.push(
      `${syntheticCaseCount} of ${cases.length} cases are labelled synthetic. Synthetic cases do not demonstrate real user behaviour.`,
    );
  }
  if (cases.length > 0 && cases.length < 30) {
    limitations.push(
      `Sample size is ${cases.length} cases. This is too small to support a confident quality claim; treat the pass rate as directional only.`,
    );
  }

  return {
    totalCases: cases.length,
    scored: scoredCases.length,
    passed,
    failed,
    unknown,
    passRate: scoredCases.length > 0 ? round((passed / scoredCases.length) * 100, 1) : null,
    passRateBasis:
      scoredCases.length > 0
        ? `${passed} passed of ${scoredCases.length} cases with a recorded result (${cases.length} supplied in total)`
        : 'not calculable: no case has a recorded result',
    excluded,
    latency: summarise(
      cases.map((c) => c.latencyMs).filter((v): v is number => v !== null),
      'ms',
    ),
    cost: summarise(
      cases.map((c) => c.costUsd).filter((v): v is number => v !== null),
      'USD',
    ),
    byCategory: [...categories.entries()]
      .map(([category, b]) => ({
        category,
        total: b.total,
        passed: b.passed,
        failed: b.failed,
        passRate: b.passed + b.failed > 0 ? round((b.passed / (b.passed + b.failed)) * 100, 1) : null,
      }))
      .sort((a, b) => b.total - a.total),
    sourceIds: [...new Set(cases.map((c) => c.sourceId))],
    syntheticCaseCount,
    limitations,
  };
}

/** Names the model is allowed to quote, mapped to the code-computed value. */
export function metricLookup(metrics: ComputedMetrics): Record<string, number | null> {
  return {
    total_cases: metrics.totalCases,
    scored_cases: metrics.scored,
    passed: metrics.passed,
    failed: metrics.failed,
    unknown: metrics.unknown,
    pass_rate: metrics.passRate,
    pass_rate_percent: metrics.passRate,
    mean_latency_ms: metrics.latency?.mean ?? null,
    median_latency_ms: metrics.latency?.median ?? null,
    p95_latency_ms: metrics.latency?.p95 ?? null,
    max_latency_ms: metrics.latency?.max ?? null,
    total_cost_usd: metrics.cost?.total ?? null,
    mean_cost_usd: metrics.cost?.mean ?? null,
  };
}

export function formatMetricsForPrompt(metrics: ComputedMetrics): string {
  const lines = [
    'METRICS COMPUTED IN CODE (authoritative — do not recalculate, do not round differently, do not infer other numbers):',
    `- cases supplied: ${metrics.totalCases}`,
    `- cases with a recorded result: ${metrics.scored}`,
    `- passed: ${metrics.passed}`,
    `- failed: ${metrics.failed}`,
    `- unknown/excluded: ${metrics.unknown}`,
    `- pass rate: ${metrics.passRate === null ? 'not calculable' : `${metrics.passRate}%`} (${metrics.passRateBasis})`,
  ];
  if (metrics.latency) {
    lines.push(
      `- latency ms: n=${metrics.latency.n} min=${metrics.latency.min} median=${metrics.latency.median} mean=${metrics.latency.mean} p95=${metrics.latency.p95} max=${metrics.latency.max}`,
    );
  } else {
    lines.push('- latency: no latency values supplied');
  }
  if (metrics.cost) {
    lines.push(
      `- cost USD: n=${metrics.cost.n} total=${metrics.cost.total} mean=${metrics.cost.mean} max=${metrics.cost.max}`,
    );
  } else {
    lines.push('- cost: no cost values supplied');
  }
  if (metrics.byCategory.length > 0) {
    lines.push('- by category: ' + metrics.byCategory.map((c) => `${c.category} ${c.passed}/${c.total} pass`).join('; '));
  }
  lines.push(`- synthetic cases: ${metrics.syntheticCaseCount}`);
  return lines.join('\n');
}
