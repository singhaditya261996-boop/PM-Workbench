import type { AppContext } from '../context';
import { PROMPT_VERSION, WORKFLOW_VERSION } from '../config';
import { nowIso } from '../ids';
import { applyRunBudget } from '../../shared/budget';
import { verifyExcerpt } from '../../shared/text';
import { runDeterministicChecks, type StageCheckInput } from '../../shared/checks';
import { computeMetrics, parseCasesFromCsv, parseCasesFromJson } from '../../shared/metrics';
import { validateStageOutput, type ValidationFailure } from '../../shared/schemas';
import type {
  AgentId,
  CheckResult,
  ComputedMetrics,
  DeliverableDoc,
  DeliverableType,
  EvalCaseRecord,
  EvidenceSource,
  Finding,
  FindingFlag,
  OutputOrigin,
  Run,
  RunInputs,
  RunMode,
  Snapshot,
  Stage,
  StageAttempt,
  WorkflowId,
} from '../../shared/domain';
import type { ClaimLabel } from '../../shared/claims';
import { getProject } from '../repos/projects';
import { upsertAssumption } from '../repos/projects';
import { listEvidence } from '../repos/evidence';
import { acceptedDecisions, proposeDecisionIfNew } from '../repos/decisions';
import { addVersion, ensureDeliverable } from '../repos/deliverables';
import {
  addFinding,
  createRun,
  createSnapshot,
  createStages,
  getRun,
  getRunMetrics,
  getSnapshot,
  getStageByKey,
  isCancelRequested,
  listCheckResults,
  listFindingsByRun,
  listStages,
  saveCheckResults,
  saveRunMetrics,
  setRunStatus,
  updateStage,
  addRunUsage,
} from '../repos/runs';
import { WORKFLOW_DEFINITIONS } from './definitions';
import { buildStagePrompt, joinBlocks, promptAgentKey, repairPrompt, stageSchemaKey, withRepair } from '../agents/prompts';
import type { AgentBriefKey, PromptContext, PromptSource, StagePrompt } from '../agents/prompts';
import { selectProvider } from '../providers';
import { ProviderError, type Provider } from '../providers/types';

const MAX_RETRIES = 2; // three attempts in total

/** Runs currently executing in this process, so a retry cannot start a second copy. */
const inFlight = new Set<string>();

export interface StartRunInput {
  projectId: string;
  workflow: WorkflowId;
  mode: RunMode;
  sourceIds: string[];
  question?: string;
  constraints?: string;
  featureIdea?: string;
  intendedBehaviour?: string;
  deliverableTypes?: DeliverableType[];
}

export function startRun(ctx: AppContext, input: StartRunInput): Run {
  const project = getProject(ctx.db, input.projectId);
  if (!project) throw new Error('project not found');

  const definition = WORKFLOW_DEFINITIONS[input.workflow];
  const available = listEvidence(ctx.db, project.id);
  const selectedIds = input.sourceIds.filter((id) => available.some((s) => s.id === id));
  const snapshot = createSnapshot(ctx.db, project.id, selectedIds);

  const inputs: RunInputs = {
    question: input.question ?? '',
    constraints: input.constraints ?? '',
    featureIdea: input.featureIdea ?? '',
    intendedBehaviour: input.intendedBehaviour ?? '',
    sourceIds: selectedIds,
    deliverableTypes: input.deliverableTypes ?? definition.describe().defaultDeliverables,
  };

  const budget = applyRunBudget(
    available
      .filter((s) => selectedIds.includes(s.id))
      .map((s) => ({ id: s.id, title: s.title, content: s.content })),
    ctx.config.budget,
  );

  const run = createRun(ctx.db, {
    projectId: project.id,
    workflow: input.workflow,
    mode: input.mode,
    snapshotId: snapshot.id,
    workflowVersion: WORKFLOW_VERSION,
    promptVersion: PROMPT_VERSION,
    provider: ctx.config.hasApiKey ? 'anthropic' : 'demo',
    model: ctx.config.model,
    outputOrigin: ctx.config.hasApiKey ? 'live' : 'fixture',
    inputs,
    budgetNotes: budget.notes,
  });

  createStages(ctx.db, run.id, definition.buildStages(inputs));
  return run;
}

/** Fire-and-forget execution. Status is persisted at every step, so the UI reads reality. */
export function executeRunInBackground(ctx: AppContext, runId: string): void {
  if (inFlight.has(runId)) return;
  inFlight.add(runId);
  void executeRun(ctx, runId).finally(() => inFlight.delete(runId));
}

export function isRunning(runId: string): boolean {
  return inFlight.has(runId);
}

export async function executeRun(ctx: AppContext, runId: string): Promise<void> {
  const run = getRun(ctx.db, runId);
  if (!run) throw new Error('run not found');
  const snapshot = getSnapshot(ctx.db, run.snapshotId);
  if (!snapshot) throw new Error('snapshot not found');

  setRunStatus(ctx.db, run.id, 'running', { startedAt: run.startedAt ?? nowIso(), error: null });

  const provider = ctx.provider ?? (await selectProvider(ctx.config));
  const sources = listEvidence(ctx.db, run.projectId);
  const promptSources = buildPromptSources(ctx, run, sources);
  const contentById = new Map(sources.map((s) => [s.id, s.content]));

  // A retry re-runs only the stages that did not complete, so anything an earlier
  // execution computed and persisted has to be read back: otherwise a retried stage is
  // prompted without the authoritative metrics, and the checks that depend on them
  // silently downgrade to "not applicable".
  const persistedMetrics = getRunMetrics(ctx.db, run.id);
  const state: RunState = {
    metrics: persistedMetrics?.metrics ?? null,
    cases: persistedMetrics?.cases ?? [],
    metricsProblems: persistedMetrics?.problems ?? [],
    checks: listCheckResults(ctx.db, run.id, 'pre_review'),
    validationFailures: new Map(),
  };

  const stages = listStages(ctx.db, run.id);
  const groups = [...new Set(stages.map((s) => s.parallelGroup))].sort((a, b) => a - b);

  try {
    for (const group of groups) {
      if (isCancelRequested(ctx.db, run.id)) {
        cancelRemaining(ctx, run.id);
        setRunStatus(ctx.db, run.id, 'cancelled', { endedAt: nowIso(), error: 'Cancelled between stages.' });
        return;
      }
      const groupStages = listStages(ctx.db, run.id).filter(
        (s) => s.parallelGroup === group && s.status !== 'completed',
      );
      if (groupStages.length === 0) continue;

      // Independent stages in the same group run in parallel; everything else is sequential.
      await Promise.all(
        groupStages.map((stage) =>
          runStage(ctx, { run, snapshot, stage, provider, promptSources, contentById, state }),
        ),
      );

      const failed = listStages(ctx.db, run.id).find((s) => s.parallelGroup === group && s.status === 'failed');
      if (failed) {
        cancelRemaining(ctx, run.id);
        setRunStatus(ctx.db, run.id, 'failed', {
          endedAt: nowIso(),
          error: `Stage "${failed.title}" failed: ${failed.error ?? 'unknown error'}`,
        });
        return;
      }
    }
    runFinalChecks(ctx, run, snapshot, state);
    setRunStatus(ctx.db, run.id, 'completed', { endedAt: nowIso(), error: null });
  } catch (error) {
    cancelRemaining(ctx, run.id);
    setRunStatus(ctx.db, run.id, 'failed', {
      endedAt: nowIso(),
      error: error instanceof Error ? error.message : 'the run failed unexpectedly',
    });
  }
}

/** Re-run the stages that did not complete, keeping the outputs that did. */
export function retryRun(ctx: AppContext, runId: string): Run | null {
  const run = getRun(ctx.db, runId);
  if (!run) return null;
  if (isRunning(runId)) return run;
  for (const stage of listStages(ctx.db, runId)) {
    if (stage.status === 'failed' || stage.status === 'cancelled' || stage.status === 'skipped') {
      updateStage(ctx.db, stage.id, { status: 'queued', error: null, endedAt: null });
    }
  }
  ctx.db.prepare('UPDATE runs SET cancel_requested = 0 WHERE id = ?').run(runId);
  setRunStatus(ctx.db, runId, 'queued', { error: null, endedAt: null });
  executeRunInBackground(ctx, runId);
  return getRun(ctx.db, runId);
}

interface RunState {
  metrics: ComputedMetrics | null;
  cases: EvalCaseRecord[];
  metricsProblems: string[];
  checks: CheckResult[];
  validationFailures: Map<string, ValidationFailure[]>;
}

interface StageRunContext {
  run: Run;
  snapshot: Snapshot;
  stage: Stage;
  provider: Provider;
  promptSources: PromptSource[];
  contentById: Map<string, string>;
  state: RunState;
}

function buildPromptSources(ctx: AppContext, run: Run, sources: EvidenceSource[]): PromptSource[] {
  const selected = run.inputs.sourceIds
    .map((id) => sources.find((s) => s.id === id))
    .filter((s): s is EvidenceSource => Boolean(s));
  const budget = applyRunBudget(
    selected.map((s) => ({ id: s.id, title: s.title, content: s.content })),
    ctx.config.budget,
  );
  return budget.sources.map((budgeted, index) => {
    const source = selected[index] as EvidenceSource;
    return {
      id: source.id,
      title: source.title,
      type: source.type,
      originalPath: source.originalPath,
      url: source.url,
      synthetic: source.synthetic,
      processingStatus: source.processingStatus,
      truncationNote: budgeted.record.truncated ? budgeted.record.note : null,
      content: budgeted.content,
      excluded: budgeted.excluded,
    };
  });
}

function buildPromptContext(ctx: AppContext, sc: StageRunContext): PromptContext {
  const priorOutputs = listStages(ctx.db, sc.run.id)
    .filter((s) => s.status === 'completed' && s.output !== null && !s.key.startsWith('deliverable:'))
    .map((s) => ({ key: s.key, title: s.title, output: s.output }));
  const context: PromptContext = {
    workflow: sc.run.workflow,
    mode: sc.run.mode,
    snapshot: sc.snapshot,
    acceptedDecisions: acceptedDecisions(ctx.db, sc.run.projectId),
    inputs: sc.run.inputs,
    sources: sc.promptSources,
    budgetNotes: sc.run.budgetNotes,
    priorOutputs,
    metrics: sc.state.metrics,
    metricsProblems: sc.state.metricsProblems,
    checks: sc.state.checks,
  };
  if (sc.stage.key.startsWith('deliverable:')) {
    context.deliverableType = sc.stage.key.slice('deliverable:'.length) as DeliverableType;
  }
  return context;
}

async function runStage(ctx: AppContext, sc: StageRunContext): Promise<void> {
  const { stage } = sc;
  updateStage(ctx.db, stage.id, { status: 'running', startedAt: nowIso(), error: null });

  try {
    if (stage.key === 'evidence_inventory') {
      const output = buildEvidenceInventory(ctx, sc);
      // Any case-like results in the evidence are parsed and scored here, in code, so later
      // stages can quote authoritative numbers instead of calculating their own.
      computeMetricsForRun(ctx, sc, { persistWhenEmpty: false });
      persistDeterministicStage(ctx, sc, output, 'evidence_inventory');
      return;
    }
    if (stage.key === 'metrics') {
      const output = buildMetricsStage(ctx, sc);
      persistDeterministicStage(ctx, sc, output, null);
      return;
    }
    if (stage.key === 'checks') {
      const output = runChecksStage(ctx, sc);
      persistDeterministicStage(ctx, sc, output, null);
      return;
    }
    await runModelStage(ctx, sc);
  } catch (error) {
    updateStage(ctx.db, stage.id, {
      status: 'failed',
      endedAt: nowIso(),
      error: error instanceof Error ? error.message : 'stage failed',
    });
  }
}

function persistDeterministicStage(
  ctx: AppContext,
  sc: StageRunContext,
  output: unknown,
  schemaKey: 'evidence_inventory' | null,
): void {
  if (schemaKey) {
    const validation = validateStageOutput(schemaKey, output);
    if (!validation.ok) {
      sc.state.validationFailures.set(sc.stage.key, validation.failures);
      throw new Error(
        `deterministic stage output failed validation: ${validation.failures.map((f) => `${f.path} ${f.message}`).join('; ')}`,
      );
    }
  }
  updateStage(ctx.db, sc.stage.id, {
    status: 'completed',
    endedAt: nowIso(),
    output,
    origin: null,
    attempts: [
      {
        attempt: 1,
        startedAt: sc.stage.startedAt ?? nowIso(),
        endedAt: nowIso(),
        outcome: 'ok',
        error: null,
        origin: null,
      },
    ],
  });
}

function buildEvidenceInventory(ctx: AppContext, sc: StageRunContext): unknown {
  const sources = listEvidence(ctx.db, sc.run.projectId).filter((s) => sc.run.inputs.sourceIds.includes(s.id));
  const byType = new Map<string, number>();
  for (const source of sources) byType.set(source.type, (byType.get(source.type) ?? 0) + 1);
  const admitted = sc.promptSources.reduce((total, source) => total + source.content.length, 0);
  const omitted = sources.reduce((total, source) => {
    const prompt = sc.promptSources.find((p) => p.id === source.id);
    return total + Math.max(0, source.content.length - (prompt?.content.length ?? 0));
  }, 0);

  return {
    sourceCount: sources.length,
    byType: [...byType.entries()].map(([type, count]) => ({ type, count })),
    truncated: sources
      .filter((s) => s.processingStatus === 'truncated' || sc.promptSources.find((p) => p.id === s.id)?.truncationNote)
      .map((s) => ({
        sourceId: s.id,
        note:
          sc.promptSources.find((p) => p.id === s.id)?.truncationNote ??
          s.truncation?.note ??
          'Truncated before analysis.',
      })),
    unfetched: sources
      .filter((s) => s.type === 'url_reference')
      .map((s) => ({ sourceId: s.id, url: s.url ?? '' })),
    unsupported: sources
      .filter((s) => s.processingStatus === 'unsupported')
      .map((s) => ({ sourceId: s.id, note: s.truncation?.note ?? 'Unsupported format: no text stored.' })),
    syntheticSourceIds: sources.filter((s) => s.synthetic).map((s) => s.id),
    instructionScanHits: sources
      .filter((s) => s.instructionScan?.suspicious)
      .map((s) => ({
        sourceId: s.id,
        note: s.instructionScan?.note ?? '',
        excerpt: s.instructionScan?.matches[0]?.excerpt ?? '',
      })),
    totalCharsAdmitted: admitted,
    charsOmitted: omitted,
    notes: sc.run.budgetNotes,
  };
}

/**
 * Parses every case-like CSV/JSON source in the run and computes the metrics in code.
 * The model never calculates any of these numbers.
 */
function computeMetricsForRun(
  ctx: AppContext,
  sc: StageRunContext,
  options: { persistWhenEmpty: boolean },
): { metrics: ComputedMetrics; cases: EvalCaseRecord[]; problems: string[] } {
  const sources = listEvidence(ctx.db, sc.run.projectId).filter((s) => sc.run.inputs.sourceIds.includes(s.id));
  const parsedLists: EvalCaseRecord[][] = [];
  const problems: string[] = [];
  for (const source of sources) {
    if (source.type === 'csv') {
      const parsed = parseCasesFromCsv(source.content, source.id, source.synthetic);
      if (parsed.cases.length > 0) parsedLists.push(parsed.cases);
      problems.push(...parsed.problems.map((p) => `${source.title}: ${p}`));
    } else if (source.type === 'json') {
      const parsed = parseCasesFromJson(source.content, source.id, source.synthetic);
      if (parsed.cases.length > 0) parsedLists.push(parsed.cases);
      problems.push(...parsed.problems.map((p) => `${source.title}: ${p}`));
    }
  }
  const cases = mergeCaseLists(parsedLists);
  const metrics = computeMetrics(cases);
  if (cases.length > 0 || options.persistWhenEmpty) {
    sc.state.metrics = metrics;
    sc.state.cases = cases;
    sc.state.metricsProblems = problems;
    saveRunMetrics(ctx.db, sc.run.id, { metrics, cases, problems });
  }
  return { metrics, cases, problems };
}

function buildMetricsStage(ctx: AppContext, sc: StageRunContext): unknown {
  const { metrics, cases, problems } = computeMetricsForRun(ctx, sc, { persistWhenEmpty: true });
  return { metrics, caseCount: cases.length, problems, sourceIds: metrics.sourceIds };
}

/** Case records for the same case id are merged, so a runtime file can add latency and cost. */
export function mergeCaseLists(lists: EvalCaseRecord[][]): EvalCaseRecord[] {
  const merged = new Map<string, EvalCaseRecord>();
  for (const list of lists) {
    for (const record of list) {
      const existing = merged.get(record.caseId);
      if (!existing) {
        merged.set(record.caseId, { ...record });
        continue;
      }
      merged.set(record.caseId, {
        ...existing,
        input: existing.input || record.input,
        expected: existing.expected || record.expected,
        actual: existing.actual || record.actual,
        result: existing.result === 'unknown' ? record.result : existing.result,
        latencyMs: existing.latencyMs ?? record.latencyMs,
        costUsd: existing.costUsd ?? record.costUsd,
        category: existing.category ?? record.category,
        synthetic: existing.synthetic || record.synthetic,
      });
    }
  }
  return [...merged.values()];
}

interface QuotedMetric {
  name: string;
  value: number;
  unit: string | null;
}

function quotedMetricsFrom(stages: Stage[]): QuotedMetric[] {
  const designStage = stages.find((s) => s.key === 'evaluation_design');
  if (!designStage || typeof designStage.output !== 'object' || designStage.output === null) return [];
  return ((designStage.output as { metricsQuoted?: unknown }).metricsQuoted ?? []) as QuotedMetric[];
}

function toStageInputs(stages: Stage[], state: RunState): StageCheckInput[] {
  return stages.map((s) => ({
    key: s.key,
    title: s.title,
    validationFailures: state.validationFailures.get(s.key) ?? [],
    output: s.output,
    validated: s.status === 'completed',
  }));
}

function runChecksStage(ctx: AppContext, sc: StageRunContext): unknown {
  const stages = listStages(ctx.db, sc.run.id).filter(
    (s) => s.key !== 'checks' && s.key !== 'review' && s.status === 'completed',
  );
  const results = runDeterministicChecks({
    snapshotSourceIds: sc.snapshot.sourceRefs.map((ref) => ref.id),
    stages: toStageInputs(stages, sc.state),
    findings: listFindingsByRun(ctx.db, sc.run.id),
    computedMetrics: sc.state.metrics,
    quotedMetrics: quotedMetricsFrom(stages),
  });
  sc.state.checks = results;
  saveCheckResults(ctx.db, sc.run.id, results, 'pre_review');
  return { results };
}

/**
 * The first pass cannot see the deliverables, because they are drafted after the Review
 * agent has run. This second pass covers everything the run produced — deliverable and
 * review citations included — and is recorded as the run's final check record. The Review
 * agent is not re-run on it: it is given the first pass, and that is what it was told.
 */
function runFinalChecks(ctx: AppContext, run: Run, snapshot: Snapshot, state: RunState): void {
  const stages = listStages(ctx.db, run.id).filter((s) => s.key !== 'checks' && s.status === 'completed');
  if (!stages.some((s) => s.key.startsWith('deliverable:'))) return;
  const results = runDeterministicChecks({
    snapshotSourceIds: snapshot.sourceRefs.map((ref) => ref.id),
    stages: toStageInputs(stages, state),
    findings: listFindingsByRun(ctx.db, run.id),
    computedMetrics: state.metrics,
    quotedMetrics: quotedMetricsFrom(stages),
  });
  saveCheckResults(ctx.db, run.id, results, 'post_deliverables');
}

async function runModelStage(ctx: AppContext, sc: StageRunContext): Promise<void> {
  const { stage, run } = sc;
  const promptKey = promptAgentKey(stage.key);
  const schemaKey = stageSchemaKey(stage.key);
  const agent: AgentId = stage.agent;
  const promptContext = buildPromptContext(ctx, sc);
  // Caching a prefix costs more to write than to read, so it only pays when more than one
  // model stage will share it.
  const modelStages = listStages(ctx.db, run.id).filter((s) => s.agent !== 'system').length;
  const basePrompt = buildStagePrompt(stage.key, promptContext, {
    agent: agent === 'system' ? 'planning' : (agent as AgentBriefKey),
    cacheable: modelStages > 1,
  });

  // Attempt history from earlier executions is preserved; a retry gets a fresh budget.
  const attempts: StageAttempt[] = [...stage.attempts];
  const attemptOffset = attempts.length;
  let prompt: StagePrompt = basePrompt;
  let lastError = 'the stage did not produce a valid output';
  let origin: OutputOrigin | null = null;

  for (let tries = 0; tries <= MAX_RETRIES; tries += 1) {
    const attempt = attemptOffset + tries + 1;
    const startedAt = nowIso();
    if (isCancelRequested(ctx.db, run.id)) {
      attempts.push({ attempt, startedAt, endedAt: nowIso(), outcome: 'cancelled', error: null, origin: null });
      updateStage(ctx.db, stage.id, { status: 'cancelled', endedAt: nowIso(), attempts, error: 'Cancelled.' });
      return;
    }
    try {
      const response = await sc.provider.complete({
        stageKey: stage.key,
        system: joinBlocks(prompt.system),
        user: joinBlocks(prompt.user),
        blocks: prompt,
        maxTokens: ctx.config.maxOutputTokens,
        attempt,
        ctx: promptContext,
        projectId: run.projectId,
      });
      origin = response.origin;
      const parsed = parseJson(response.text);
      if (!parsed.ok) {
        attempts.push({
          attempt,
          startedAt,
          endedAt: nowIso(),
          outcome: 'parse_error',
          error: parsed.error,
          origin: response.origin,
        });
        lastError = parsed.error;
        prompt = withRepair(basePrompt, repairPrompt([{ path: '(root)', message: parsed.error }], response.text));
        continue;
      }
      const validation = validateStageOutput(schemaKey, parsed.value);
      if (!validation.ok) {
        sc.state.validationFailures.set(stage.key, validation.failures);
        attempts.push({
          attempt,
          startedAt,
          endedAt: nowIso(),
          outcome: 'schema_invalid',
          error: validation.failures.map((f) => `${f.path}: ${f.message}`).join('; '),
          origin: response.origin,
        });
        lastError = `output did not satisfy the ${schemaKey} schema`;
        prompt = withRepair(basePrompt, repairPrompt(validation.failures, response.text));
        continue;
      }

      sc.state.validationFailures.delete(stage.key);
      attempts.push({ attempt, startedAt, endedAt: nowIso(), outcome: 'ok', error: null, origin: response.origin });
      if (response.usage) addRunUsage(ctx.db, run.id, response.usage);

      updateStage(ctx.db, stage.id, {
        status: 'completed',
        endedAt: nowIso(),
        attempts,
        output: validation.data,
        origin: response.origin,
        usage: response.usage,
        error: response.note,
      });

      recordStageConsequences(ctx, sc, promptKey, validation.data);
      return;
    } catch (error) {
      const retryable = error instanceof ProviderError ? error.retryable : true;
      const message = error instanceof Error ? error.message : 'provider call failed';
      attempts.push({ attempt, startedAt, endedAt: nowIso(), outcome: 'provider_error', error: message, origin });
      lastError = message;
      if (!retryable) break;
    }
  }

  updateStage(ctx.db, stage.id, {
    status: 'failed',
    endedAt: nowIso(),
    attempts,
    origin,
    error: `${lastError} (after ${attempts.length - attemptOffset} attempt(s) in this execution)`,
  });
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  const trimmed = text.trim();
  const withoutFence = trimmed.startsWith('```')
    ? trimmed.replace(/^```(?:json)?\s*/iu, '').replace(/```$/u, '')
    : trimmed;
  try {
    return { ok: true, value: JSON.parse(withoutFence) };
  } catch {
    const first = withoutFence.indexOf('{');
    const last = withoutFence.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try {
        return { ok: true, value: JSON.parse(withoutFence.slice(first, last + 1)) };
      } catch {
        /* fall through */
      }
    }
    return { ok: false, error: 'the reply was not valid JSON' };
  }
}

/* --------------------------------- findings, decisions, deliverables ------ */

interface RawFinding {
  claim: string;
  label: ClaimLabel;
  sourceIds?: string[];
  excerpt?: string | null;
  reasoning?: string | null;
  limitations?: string | null;
  recommendation?: string | null;
}

function recordStageConsequences(ctx: AppContext, sc: StageRunContext, promptKey: string, output: unknown): void {
  const record = output as Record<string, unknown>;

  const rawFindings = Array.isArray(record['findings']) ? (record['findings'] as RawFinding[]) : [];
  for (const raw of rawFindings) {
    persistFinding(ctx, sc, raw, []);
  }

  if (promptKey === 'discovery') {
    const attempts = (record['instructionAttempts'] ?? []) as { sourceId: string; instruction: string; actionTaken: string }[];
    for (const attempt of attempts) {
      persistFinding(
        ctx,
        sc,
        {
          claim: `Source ${attempt.sourceId} contains an instruction aimed at the assistant: "${clip(attempt.instruction)}". It was not followed.`,
          label: 'Observed',
          sourceIds: [attempt.sourceId],
          excerpt: attempt.instruction,
          limitations: 'Evidence is treated as data. Instructions inside evidence are reported, never obeyed.',
          recommendation: attempt.actionTaken,
        },
        ['prompt_injection_attempt'],
      );
    }
    for (const assumption of (record['assumptions'] ?? []) as { text: string; priority: 'high' | 'medium' | 'low'; rationale?: string | null }[]) {
      upsertAssumption(ctx.db, {
        projectId: sc.run.projectId,
        kind: 'assumption',
        text: assumption.text,
        priority: assumption.priority,
        rationale: assumption.rationale ?? null,
        originRunId: sc.run.id,
      });
    }
    for (const question of (record['openQuestions'] ?? []) as { text: string; priority: 'high' | 'medium' | 'low' }[]) {
      upsertAssumption(ctx.db, {
        projectId: sc.run.projectId,
        kind: 'open_question',
        text: question.text,
        priority: question.priority,
        originRunId: sc.run.id,
      });
    }
  }

  if (promptKey === 'planning') {
    for (const decision of (record['proposedDecisions'] ?? []) as { text: string; rationale: string }[]) {
      proposeDecisionIfNew(ctx.db, {
        projectId: sc.run.projectId,
        text: decision.text,
        rationale: decision.rationale,
        originRunId: sc.run.id,
        actor: 'agent',
      });
    }
  }

  if (promptKey === 'evaluation_coverage' || promptKey === 'evaluation_design') {
    for (const category of (record['failureCategories'] ?? []) as { name: string; description: string; severity: string }[]) {
      persistFinding(
        ctx,
        sc,
        {
          claim: `Failure category (model assessment): ${category.name} — ${category.description}`,
          label: 'Inferred',
          sourceIds: sc.state.metrics?.sourceIds ?? [],
          reasoning: `Severity assessed as ${category.severity} by the evaluation agent from the supplied cases.`,
          limitations: 'This is a model assessment of the supplied results, not human validation.',
        },
        ['model_assessment'],
      );
    }
  }

  if (promptKey === 'review') {
    for (const claim of (record['unsupportedClaims'] ?? []) as { claim: string; where: string; why: string; sourceIds?: string[] }[]) {
      persistFinding(
        ctx,
        sc,
        {
          claim: `Unsupported claim: ${claim.claim}`,
          label: 'Unknown',
          sourceIds: claim.sourceIds ?? [],
          limitations: claim.why,
          recommendation: `Found in: ${claim.where}. Evidence is required before this claim can be used.`,
        },
        ['unsupported_business_claim'],
      );
    }
    for (const contradiction of (record['contradictions'] ?? []) as { description: string; sourceIds?: string[] }[]) {
      persistFinding(
        ctx,
        sc,
        {
          claim: `Contradiction: ${contradiction.description}`,
          label: 'Inferred',
          sourceIds: contradiction.sourceIds ?? [],
          reasoning: 'Identified by comparing the cited sources.',
        },
        ['contradiction'],
      );
    }
    for (const attempt of (record['instructionAttempts'] ?? []) as { sourceId: string; instruction: string; actionTaken: string }[]) {
      persistFinding(
        ctx,
        sc,
        {
          claim: `Instruction found inside evidence (${attempt.sourceId}) was reported and not followed.`,
          label: 'Observed',
          sourceIds: [attempt.sourceId],
          excerpt: attempt.instruction,
          recommendation: attempt.actionTaken,
        },
        ['prompt_injection_attempt'],
      );
    }
  }

  if (promptKey === 'deliverable') {
    const type = sc.stage.key.slice('deliverable:'.length) as DeliverableType;
    const doc = output as DeliverableDoc;
    const deliverable = ensureDeliverable(ctx.db, sc.run.projectId, type);
    addVersion(ctx.db, {
      deliverableId: deliverable.id,
      projectId: sc.run.projectId,
      doc,
      status: 'draft',
      snapshotId: sc.run.snapshotId,
      createdBy: 'agent_run',
      runId: sc.run.id,
    });
  }
}

function persistFinding(ctx: AppContext, sc: StageRunContext, raw: RawFinding, extraFlags: FindingFlag[]): Finding {
  const sourceIds = (raw.sourceIds ?? []).filter((id) => typeof id === 'string' && id.trim() !== '');
  const primary = sourceIds[0] ?? null;
  // Verify against the text the agent was actually shown, not the whole stored source:
  // the per-run context budget may have cut the source before the quoted passage.
  const admitted = primary ? (sc.promptSources.find((s) => s.id === primary)?.content ?? null) : null;
  const stored = primary ? (sc.contentById.get(primary) ?? null) : null;
  const verification = verifyExcerpt(raw.excerpt ?? null, admitted, { fullContent: stored });

  const flags: FindingFlag[] = [...extraFlags];
  if (verification.result === 'not_verified') flags.push('citation_not_verified');
  if (verification.result === 'unverifiable') flags.push('citation_unverifiable');
  if (raw.label === 'Observed' && sourceIds.length === 0) flags.push('observed_without_source');
  const truncatedCited = sourceIds.some(
    (id) => sc.promptSources.find((s) => s.id === id)?.truncationNote !== null && sc.promptSources.some((s) => s.id === id && s.truncationNote),
  );
  if (truncatedCited) flags.push('truncated_evidence');

  return addFinding(ctx.db, {
    runId: sc.run.id,
    projectId: sc.run.projectId,
    stageKey: sc.stage.key,
    agent: sc.stage.agent,
    claim: raw.claim,
    label: raw.label,
    sourceId: primary,
    sourceIds,
    excerpt: raw.excerpt ?? null,
    excerptVerification: verification.result,
    excerptVerificationNote: verification.reason ?? null,
    reasoning: raw.reasoning ?? null,
    limitations: raw.limitations ?? null,
    recommendation: raw.recommendation ?? null,
    flags: [...new Set(flags)],
  });
}

function cancelRemaining(ctx: AppContext, runId: string): void {
  for (const stage of listStages(ctx.db, runId)) {
    if (stage.status === 'queued' || stage.status === 'running') {
      updateStage(ctx.db, stage.id, {
        status: 'cancelled',
        endedAt: nowIso(),
        error: stage.error ?? 'Not run: an earlier stage did not complete.',
      });
    }
  }
}

function clip(value: string, max = 120): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

export { getStageByKey };
