import type { CheckIssue, CheckResult, ComputedMetrics, Finding } from './domain';
import { metricLookup } from './metrics';
import { CLAIM_LABEL_DEFINITIONS } from './claims';

/**
 * Deterministic checks. These run in code, before the Review agent, and their results are
 * passed to it. They never ask a model whether something is true.
 */

export interface StageCheckInput {
  key: string;
  title: string;
  /** Validation failures recorded while persisting this stage, if any. */
  validationFailures: { path: string; message: string }[];
  /** The validated output, used to harvest cited source ids. */
  output: unknown;
  validated: boolean;
}

export interface CheckInput {
  snapshotSourceIds: string[];
  stages: StageCheckInput[];
  findings: Finding[];
  computedMetrics: ComputedMetrics | null;
  quotedMetrics: { name: string; value: number; unit: string | null }[];
}

/**
 * Collect every cited source id anywhere in an object tree. `citedSourceIds` is included
 * because that is what the deliverable document model calls the same thing.
 */
const SOURCE_ID_LIST_KEYS = new Set(['sourceIds', 'citedSourceIds']);

export function harvestSourceIds(value: unknown, acc = new Map<string, number>()): Map<string, number> {
  if (Array.isArray(value)) {
    for (const item of value) harvestSourceIds(item, acc);
    return acc;
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (SOURCE_ID_LIST_KEYS.has(key) && Array.isArray(child)) {
        for (const id of child) {
          if (typeof id === 'string' && id.trim() !== '') acc.set(id, (acc.get(id) ?? 0) + 1);
        }
        continue;
      }
      if (key === 'sourceId' && typeof child === 'string' && child.trim() !== '') {
        acc.set(child, (acc.get(child) ?? 0) + 1);
        continue;
      }
      harvestSourceIds(child, acc);
    }
  }
  return acc;
}

function checkCitedSourcesExist(input: CheckInput): CheckResult {
  const known = new Set(input.snapshotSourceIds);
  const issues: CheckIssue[] = [];
  let checked = 0;
  for (const stage of input.stages) {
    const cited = harvestSourceIds(stage.output);
    for (const [id, count] of cited) {
      checked += count;
      if (!known.has(id)) {
        issues.push({
          severity: 'error',
          message: `Stage "${stage.title}" cites source id "${id}", which is not in this run's snapshot.`,
          stageKey: stage.key,
          sourceId: id,
        });
      }
    }
  }
  for (const finding of input.findings) {
    for (const id of finding.sourceIds) {
      checked += 1;
      if (!known.has(id)) {
        issues.push({
          severity: 'error',
          message: `Finding "${truncate(finding.claim)}" cites source id "${id}", which is not in this run's snapshot.`,
          findingClaim: finding.claim,
          sourceId: id,
        });
      }
    }
  }
  return { name: 'cited_sources_exist', status: issues.length === 0 ? 'pass' : 'fail', checked, issues };
}

function checkExcerptsExact(input: CheckInput): CheckResult {
  const withExcerpts = input.findings.filter((f) => f.excerpt !== null && f.excerpt.trim() !== '');
  const issues: CheckIssue[] = withExcerpts
    .filter((f) => f.excerptVerification !== 'verified')
    .map((f) =>
      f.excerptVerification === 'unverifiable'
        ? {
            // Not a fabrication: the context budget cut the source before the agent saw
            // this text, so the check cannot speak to it either way.
            severity: 'warning' as const,
            message: `Finding "${truncate(f.claim)}" quotes ${f.sourceId ?? 'a source'} beyond the portion admitted to this run, so the quotation could not be verified${
              f.excerptVerificationNote ? ` (${f.excerptVerificationNote})` : ''
            }. Re-run with a larger context budget to check it.`,
            findingClaim: f.claim,
            ...(f.sourceId ? { sourceId: f.sourceId } : {}),
          }
        : {
            severity: 'error' as const,
            message: `Finding "${truncate(f.claim)}" quotes an excerpt that is not an exact substring of ${f.sourceId ?? 'the cited source'}${
              f.excerptVerificationNote ? ` (${f.excerptVerificationNote})` : ''
            }. The finding is marked "citation not verified".`,
            findingClaim: f.claim,
            ...(f.sourceId ? { sourceId: f.sourceId } : {}),
          },
    );
  return {
    name: 'excerpts_exact',
    status:
      withExcerpts.length === 0
        ? 'not_applicable'
        : issues.some((i) => i.severity === 'error')
          ? 'fail'
          : 'pass',
    checked: withExcerpts.length,
    issues,
  };
}

function checkRequiredFields(input: CheckInput): CheckResult {
  const issues: CheckIssue[] = [];
  for (const stage of input.stages) {
    if (!stage.validated) {
      issues.push({
        severity: 'error',
        message: `Stage "${stage.title}" produced output that did not satisfy its schema.`,
        stageKey: stage.key,
      });
    }
    for (const failure of stage.validationFailures) {
      issues.push({
        severity: 'error',
        message: `Stage "${stage.title}": ${failure.path} — ${failure.message}`,
        stageKey: stage.key,
      });
    }
  }
  return {
    name: 'required_fields_present',
    status: issues.length === 0 ? 'pass' : 'fail',
    checked: input.stages.length,
    issues,
  };
}

function checkObservedRequiresSource(input: CheckInput): CheckResult {
  const issues: CheckIssue[] = [];
  let checked = 0;
  for (const finding of input.findings) {
    const definition = CLAIM_LABEL_DEFINITIONS[finding.label];
    if (!definition.requiresSource) continue;
    checked += 1;
    if (finding.sourceIds.length === 0) {
      issues.push({
        severity: 'error',
        message: `Finding "${truncate(finding.claim)}" is labelled ${finding.label} but cites no source.`,
        findingClaim: finding.claim,
      });
    }
    if (finding.label === 'Observed' && (finding.excerpt === null || finding.excerpt.trim() === '')) {
      issues.push({
        severity: 'warning',
        message: `Finding "${truncate(finding.claim)}" is labelled Observed but quotes no excerpt, so the claim cannot be verified against the artefact.`,
        findingClaim: finding.claim,
      });
    }
    if (definition.requiresReasoning && (finding.reasoning === null || finding.reasoning.trim() === '')) {
      issues.push({
        severity: 'warning',
        message: `Finding "${truncate(finding.claim)}" is labelled ${finding.label}, which requires the reasoning to be stated.`,
        findingClaim: finding.claim,
      });
    }
  }
  return {
    name: 'observed_requires_source',
    status: checked === 0 ? 'not_applicable' : issues.some((i) => i.severity === 'error') ? 'fail' : 'pass',
    checked,
    issues,
  };
}

function checkMetricsMatch(input: CheckInput): CheckResult {
  if (!input.computedMetrics) {
    return { name: 'calculated_metrics_match', status: 'not_applicable', checked: 0, issues: [] };
  }
  const lookup = metricLookup(input.computedMetrics);
  const issues: CheckIssue[] = [];
  let checked = 0;
  for (const quoted of input.quotedMetrics) {
    const key = quoted.name.trim().toLowerCase().replace(/[\s-]+/gu, '_');
    const expected = lookup[key];
    if (expected === undefined) {
      issues.push({
        severity: 'warning',
        message: `The model quoted a metric "${quoted.name}" that is not one of the values computed in code. It is not shown as a calculated result.`,
      });
      continue;
    }
    checked += 1;
    if (expected === null) {
      issues.push({
        severity: 'error',
        message: `The model quoted ${quoted.name} = ${quoted.value}, but this metric is not calculable from the supplied results.`,
      });
      continue;
    }
    if (Math.abs(expected - quoted.value) > 0.051) {
      issues.push({
        severity: 'error',
        message: `The model quoted ${quoted.name} = ${quoted.value}; the value computed in code is ${expected}. The computed value is authoritative.`,
      });
    }
  }
  return {
    name: 'calculated_metrics_match',
    status: issues.some((i) => i.severity === 'error') ? 'fail' : 'pass',
    checked,
    issues,
  };
}

function truncate(value: string, max = 70): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

export function runDeterministicChecks(input: CheckInput): CheckResult[] {
  return [
    checkCitedSourcesExist(input),
    checkExcerptsExact(input),
    checkRequiredFields(input),
    checkObservedRequiresSource(input),
    checkMetricsMatch(input),
  ];
}

export function formatChecksForReview(results: CheckResult[]): string {
  const lines = ['DETERMINISTIC CHECK RESULTS (computed in code before you were called):'];
  for (const result of results) {
    lines.push(`- ${result.name}: ${result.status.toUpperCase()} (${result.checked} checked)`);
    for (const issue of result.issues) {
      lines.push(`    [${issue.severity}] ${issue.message}`);
    }
  }
  lines.push('');
  lines.push(
    'Treat these results as facts. Any finding whose excerpt failed verification must be reported as a required correction, not restated as supported.',
  );
  return lines.join('\n');
}
