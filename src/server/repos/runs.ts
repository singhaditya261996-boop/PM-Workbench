import type { Db } from '../db';
import { bool, intBool, jsonColumn, nullableStr, num, str, toJson } from '../db';
import { newId, nowIso } from '../ids';
import type {
  AgentId,
  CheckPhase,
  CheckResult,
  RunCheckResult,
  ComputedMetrics,
  EvalCaseRecord,
  Finding,
  FindingFlag,
  OutputOrigin,
  Run,
  RunInputs,
  RunMode,
  RunStatus,
  Snapshot,
  SnapshotSourceRef,
  Stage,
  StageAttempt,
  StageStatus,
  UsageData,
  WorkflowId,
} from '../../shared/domain';
import type { ClaimLabel } from '../../shared/claims';
import { getProject } from './projects';
import { listEvidence } from './evidence';
import { acceptedDecisions } from './decisions';

type Row = Record<string, unknown>;

/* ---------------------------------------------------------------- snapshots */

function mapSnapshot(row: Row): Snapshot {
  return {
    id: str(row['id']),
    projectId: str(row['project_id']),
    createdAt: str(row['created_at']),
    projectFields: jsonColumn(row['project_fields_json'], {} as Snapshot['projectFields']),
    sourceRefs: jsonColumn<SnapshotSourceRef[]>(row['source_refs_json'], []),
    acceptedDecisionIds: jsonColumn<string[]>(row['accepted_decision_ids_json'], []),
  };
}

/** Immutable record of exactly what a run was given. */
export function createSnapshot(db: Db, projectId: string, sourceIds: string[]): Snapshot {
  const project = getProject(db, projectId);
  if (!project) throw new Error(`project ${projectId} not found`);
  const selected = new Set(sourceIds);
  const sources = listEvidence(db, projectId).filter((s) => selected.has(s.id));
  const refs: SnapshotSourceRef[] = sources.map((s) => ({
    id: s.id,
    title: s.title,
    contentHash: s.contentHash,
    processingStatus: s.processingStatus,
    truncated: s.processingStatus === 'truncated',
  }));
  const decisionIds = acceptedDecisions(db, projectId).map((d) => d.id);
  const id = newId('snp');
  const at = nowIso();
  const fields = {
    id: project.id,
    name: project.name,
    description: project.description,
    stage: project.stage,
    targetUser: project.targetUser,
    buyer: project.buyer,
    problemStatement: project.problemStatement,
    currentCapabilities: project.currentCapabilities,
    myContribution: project.myContribution,
    constraints: project.constraints,
    synthetic: project.synthetic,
  };
  db.prepare(
    `INSERT INTO snapshots (id, project_id, created_at, project_fields_json, source_refs_json, accepted_decision_ids_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, projectId, at, toJson(fields), toJson(refs), toJson(decisionIds));
  const row = db.prepare('SELECT * FROM snapshots WHERE id = ?').get(id) as Row;
  return mapSnapshot(row);
}

export function getSnapshot(db: Db, id: string): Snapshot | null {
  const row = db.prepare('SELECT * FROM snapshots WHERE id = ?').get(id) as Row | undefined;
  return row ? mapSnapshot(row) : null;
}

/* --------------------------------------------------------------------- runs */

export function mapRun(row: Row): Run {
  return {
    id: str(row['id']),
    projectId: str(row['project_id']),
    workflow: str(row['workflow']) as WorkflowId,
    mode: str(row['mode']) as RunMode,
    snapshotId: str(row['snapshot_id']),
    workflowVersion: str(row['workflow_version']),
    promptVersion: str(row['prompt_version']),
    provider: str(row['provider']),
    model: str(row['model']),
    outputOrigin: str(row['output_origin']) as OutputOrigin,
    status: str(row['status']) as RunStatus,
    createdAt: str(row['created_at']),
    startedAt: nullableStr(row['started_at']),
    endedAt: nullableStr(row['ended_at']),
    error: nullableStr(row['error']),
    usage: jsonColumn<UsageData | null>(row['usage_json'], null),
    inputs: jsonColumn<RunInputs>(row['inputs_json'], {
      question: '',
      constraints: '',
      featureIdea: '',
      intendedBehaviour: '',
      sourceIds: [],
      deliverableTypes: [],
    }),
    budgetNotes: jsonColumn<string[]>(row['budget_notes_json'], []),
    cancelRequested: bool(row['cancel_requested']),
  };
}

export interface CreateRunInput {
  projectId: string;
  workflow: WorkflowId;
  mode: RunMode;
  snapshotId: string;
  workflowVersion: string;
  promptVersion: string;
  provider: string;
  model: string;
  outputOrigin: OutputOrigin;
  inputs: RunInputs;
  budgetNotes: string[];
}

export function createRun(db: Db, input: CreateRunInput): Run {
  const id = newId('run');
  const at = nowIso();
  db.prepare(
    `INSERT INTO runs (id, project_id, workflow, mode, snapshot_id, workflow_version, prompt_version,
       provider, model, output_origin, status, created_at, inputs_json, budget_notes_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?)`,
  ).run(
    id,
    input.projectId,
    input.workflow,
    input.mode,
    input.snapshotId,
    input.workflowVersion,
    input.promptVersion,
    input.provider,
    input.model,
    input.outputOrigin,
    at,
    toJson(input.inputs),
    toJson(input.budgetNotes),
  );
  const run = getRun(db, id);
  if (!run) throw new Error('run insert failed');
  return run;
}

export function getRun(db: Db, id: string): Run | null {
  const row = db.prepare('SELECT * FROM runs WHERE id = ?').get(id) as Row | undefined;
  return row ? mapRun(row) : null;
}

export function listRuns(db: Db, projectId: string): Run[] {
  return (
    db.prepare('SELECT * FROM runs WHERE project_id = ? ORDER BY created_at DESC, rowid DESC').all(projectId) as Row[]
  ).map(mapRun);
}

export function setRunStatus(
  db: Db,
  id: string,
  status: RunStatus,
  patch: { error?: string | null; startedAt?: string | null; endedAt?: string | null } = {},
): void {
  const run = getRun(db, id);
  if (!run) return;
  db.prepare('UPDATE runs SET status = ?, error = ?, started_at = ?, ended_at = ? WHERE id = ?').run(
    status,
    patch.error === undefined ? run.error : patch.error,
    patch.startedAt === undefined ? run.startedAt : patch.startedAt,
    patch.endedAt === undefined ? run.endedAt : patch.endedAt,
    id,
  );
}

export function addRunUsage(db: Db, id: string, usage: UsageData): void {
  const run = getRun(db, id);
  if (!run) return;
  const current = run.usage;
  const sum = (a: number | null | undefined, b: number | null | undefined): number | null =>
    a === null || a === undefined ? (b ?? null) : (a ?? 0) + (b ?? 0);
  const merged: UsageData = {
    inputTokens: (current?.inputTokens ?? 0) + (usage.inputTokens ?? 0),
    outputTokens: (current?.outputTokens ?? 0) + (usage.outputTokens ?? 0),
    model: usage.model ?? current?.model ?? null,
    provider: usage.provider ?? current?.provider ?? null,
    cacheReadInputTokens: sum(current?.cacheReadInputTokens, usage.cacheReadInputTokens),
    cacheWriteInputTokens: sum(current?.cacheWriteInputTokens, usage.cacheWriteInputTokens),
  };
  db.prepare('UPDATE runs SET usage_json = ? WHERE id = ?').run(toJson(merged), id);
}

export function requestCancel(db: Db, id: string): void {
  db.prepare('UPDATE runs SET cancel_requested = 1 WHERE id = ?').run(id);
}

export function isCancelRequested(db: Db, id: string): boolean {
  const row = db.prepare('SELECT cancel_requested FROM runs WHERE id = ?').get(id) as Row | undefined;
  return row ? bool(row['cancel_requested']) : false;
}

/** Startup recovery: a run left running cannot be resumed in place, so it is marked interrupted. */
export function markInterruptedRuns(db: Db): number {
  const at = nowIso();
  const result = db
    .prepare(
      `UPDATE runs SET status = 'interrupted', ended_at = COALESCE(ended_at, ?),
        error = COALESCE(error, 'The process stopped while this run was in progress. Retry from the failed stage.')
       WHERE status IN ('running', 'queued')`,
    )
    .run(at);
  db.prepare(
    `UPDATE stages SET status = 'cancelled', ended_at = COALESCE(ended_at, ?),
       error = COALESCE(error, 'Interrupted when the process stopped.')
     WHERE status IN ('running', 'queued') AND run_id IN (SELECT id FROM runs WHERE status = 'interrupted')`,
  ).run(at);
  return num(result.changes);
}

/* ------------------------------------------------------------------- stages */

function mapStage(row: Row): Stage {
  return {
    id: str(row['id']),
    runId: str(row['run_id']),
    agent: str(row['agent']) as AgentId,
    key: str(row['stage_key']),
    title: str(row['title']),
    status: str(row['status']) as StageStatus,
    startedAt: nullableStr(row['started_at']),
    endedAt: nullableStr(row['ended_at']),
    attempts: jsonColumn<StageAttempt[]>(row['attempts_json'], []),
    error: nullableStr(row['error']),
    output: jsonColumn<unknown>(row['output_json'], null),
    orderIndex: num(row['order_index']),
    parallelGroup: num(row['parallel_group']),
    origin: nullableStr(row['origin']) as OutputOrigin | null,
    usage: jsonColumn<UsageData | null>(row['usage_json'], null),
  };
}

export interface StageSpec {
  agent: AgentId;
  key: string;
  title: string;
  orderIndex: number;
  parallelGroup: number;
}

export function createStages(db: Db, runId: string, specs: StageSpec[]): Stage[] {
  for (const spec of specs) {
    db.prepare(
      `INSERT INTO stages (id, run_id, agent, stage_key, title, status, order_index, parallel_group)
       VALUES (?, ?, ?, ?, ?, 'queued', ?, ?)`,
    ).run(newId('stg'), runId, spec.agent, spec.key, spec.title, spec.orderIndex, spec.parallelGroup);
  }
  return listStages(db, runId);
}

export function listStages(db: Db, runId: string): Stage[] {
  return (
    db.prepare('SELECT * FROM stages WHERE run_id = ? ORDER BY order_index ASC').all(runId) as Row[]
  ).map(mapStage);
}

export function getStageByKey(db: Db, runId: string, key: string): Stage | null {
  const row = db.prepare('SELECT * FROM stages WHERE run_id = ? AND stage_key = ?').get(runId, key) as Row | undefined;
  return row ? mapStage(row) : null;
}

export interface StagePatch {
  status?: StageStatus;
  startedAt?: string | null;
  endedAt?: string | null;
  attempts?: StageAttempt[];
  error?: string | null;
  output?: unknown;
  origin?: OutputOrigin | null;
  usage?: UsageData | null;
}

export function updateStage(db: Db, stageId: string, patch: StagePatch): Stage | null {
  const row = db.prepare('SELECT * FROM stages WHERE id = ?').get(stageId) as Row | undefined;
  if (!row) return null;
  const current = mapStage(row);
  db.prepare(
    `UPDATE stages SET status = ?, started_at = ?, ended_at = ?, attempts_json = ?, error = ?,
       output_json = ?, origin = ?, usage_json = ? WHERE id = ?`,
  ).run(
    patch.status ?? current.status,
    patch.startedAt === undefined ? current.startedAt : patch.startedAt,
    patch.endedAt === undefined ? current.endedAt : patch.endedAt,
    toJson(patch.attempts ?? current.attempts),
    patch.error === undefined ? current.error : patch.error,
    patch.output === undefined ? toJson(current.output) : toJson(patch.output),
    patch.origin === undefined ? current.origin : patch.origin,
    patch.usage === undefined ? toJson(current.usage) : toJson(patch.usage),
    stageId,
  );
  const updated = db.prepare('SELECT * FROM stages WHERE id = ?').get(stageId) as Row;
  return mapStage(updated);
}

/* ----------------------------------------------------------------- findings */

function mapFinding(row: Row): Finding {
  return {
    id: str(row['id']),
    runId: str(row['run_id']),
    projectId: str(row['project_id']),
    stageKey: str(row['stage_key']),
    agent: str(row['agent']) as AgentId,
    claim: str(row['claim']),
    label: str(row['label']) as ClaimLabel,
    sourceId: nullableStr(row['source_id']),
    sourceIds: jsonColumn<string[]>(row['source_ids_json'], []),
    excerpt: nullableStr(row['excerpt']),
    excerptVerification: str(row['excerpt_verification']) as Finding['excerptVerification'],
    excerptVerificationNote: nullableStr(row['excerpt_verification_note']),
    reasoning: nullableStr(row['reasoning']),
    limitations: nullableStr(row['limitations']),
    recommendation: nullableStr(row['recommendation']),
    flags: jsonColumn<FindingFlag[]>(row['flags_json'], []),
    createdAt: str(row['created_at']),
  };
}

export type FindingInsert = Omit<Finding, 'id' | 'createdAt'>;

export function addFinding(db: Db, finding: FindingInsert): Finding {
  const id = newId('fnd');
  const at = nowIso();
  db.prepare(
    `INSERT INTO findings (id, run_id, project_id, stage_key, agent, claim, label, source_id, source_ids_json,
       excerpt, excerpt_verification, excerpt_verification_note, reasoning, limitations, recommendation,
       flags_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    finding.runId,
    finding.projectId,
    finding.stageKey,
    finding.agent,
    finding.claim,
    finding.label,
    finding.sourceId,
    toJson(finding.sourceIds),
    finding.excerpt,
    finding.excerptVerification,
    finding.excerptVerificationNote,
    finding.reasoning,
    finding.limitations,
    finding.recommendation,
    toJson(finding.flags),
    at,
  );
  const row = db.prepare('SELECT * FROM findings WHERE id = ?').get(id) as Row;
  return mapFinding(row);
}

export function listFindingsByRun(db: Db, runId: string): Finding[] {
  return (
    db.prepare('SELECT * FROM findings WHERE run_id = ? ORDER BY rowid ASC').all(runId) as Row[]
  ).map(mapFinding);
}

export function listFindingsByProject(db: Db, projectId: string): Finding[] {
  return (
    db.prepare('SELECT * FROM findings WHERE project_id = ? ORDER BY created_at DESC, rowid DESC').all(projectId) as Row[]
  ).map(mapFinding);
}

export function updateFindingFlags(db: Db, id: string, flags: FindingFlag[]): void {
  db.prepare('UPDATE findings SET flags_json = ? WHERE id = ?').run(toJson(flags), id);
}

/* ------------------------------------------------------------------- checks */

export function saveCheckResults(
  db: Db,
  runId: string,
  results: CheckResult[],
  phase: CheckPhase = 'pre_review',
): void {
  db.prepare('DELETE FROM check_results WHERE run_id = ? AND phase = ?').run(runId, phase);
  const at = nowIso();
  for (const result of results) {
    db.prepare(
      `INSERT INTO check_results (id, run_id, name, status, checked, issues_json, created_at, phase)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(newId('chk'), runId, result.name, result.status, result.checked, toJson(result.issues), at, phase);
  }
}

/** Omit `phase` for every recorded pass, in the order they ran. */
export function listCheckResults(db: Db, runId: string, phase?: CheckPhase): RunCheckResult[] {
  const rows = (
    phase === undefined
      ? db.prepare('SELECT * FROM check_results WHERE run_id = ? ORDER BY rowid ASC').all(runId)
      : db.prepare('SELECT * FROM check_results WHERE run_id = ? AND phase = ? ORDER BY rowid ASC').all(runId, phase)
  ) as Row[];
  return rows.map((row) => ({
    name: str(row['name']) as CheckResult['name'],
    status: str(row['status']) as CheckResult['status'],
    checked: num(row['checked']),
    issues: jsonColumn<CheckResult['issues']>(row['issues_json'], []),
    phase: (str(row['phase']) || 'pre_review') as CheckPhase,
  }));
}

/**
 * The authoritative results for a finished run: the pass that ran after the deliverables
 * were drafted where there is one, otherwise the pass the Review agent saw.
 */
export function effectiveCheckResults(db: Db, runId: string): RunCheckResult[] {
  const post = listCheckResults(db, runId, 'post_deliverables');
  return post.length > 0 ? post : listCheckResults(db, runId, 'pre_review');
}

/* ------------------------------------------------------------------ metrics */

export interface RunMetricsRecord {
  metrics: ComputedMetrics;
  cases: EvalCaseRecord[];
  problems: string[];
}

export function saveRunMetrics(db: Db, runId: string, record: RunMetricsRecord): void {
  db.prepare(
    `INSERT INTO run_metrics (run_id, metrics_json, cases_json, problems_json, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(run_id) DO UPDATE SET metrics_json = excluded.metrics_json,
       cases_json = excluded.cases_json, problems_json = excluded.problems_json`,
  ).run(runId, toJson(record.metrics), toJson(record.cases), toJson(record.problems), nowIso());
}

export function getRunMetrics(db: Db, runId: string): RunMetricsRecord | null {
  const row = db.prepare('SELECT * FROM run_metrics WHERE run_id = ?').get(runId) as Row | undefined;
  if (!row) return null;
  return {
    metrics: jsonColumn<ComputedMetrics>(row['metrics_json'], null as unknown as ComputedMetrics),
    cases: jsonColumn<EvalCaseRecord[]>(row['cases_json'], []),
    problems: jsonColumn<string[]>(row['problems_json'], []),
  };
}

export { intBool };
