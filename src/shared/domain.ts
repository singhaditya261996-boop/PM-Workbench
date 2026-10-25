import type { ClaimLabel } from './claims';
import type { TruncationRecord } from './budget';
import type { ExcerptVerification } from './text';

export type { ClaimLabel, ExcerptVerification };

/* ------------------------------------------------------------------ project */

export const PROJECT_STAGES = ['idea', 'prototype', 'internal_test', 'pilot', 'production'] as const;
export type ProjectStage = (typeof PROJECT_STAGES)[number];

export const PROJECT_STAGE_LABELS: Record<ProjectStage, string> = {
  idea: 'Idea',
  prototype: 'Prototype',
  internal_test: 'Internal test',
  pilot: 'Pilot',
  production: 'Production',
};

export interface Project {
  id: string;
  name: string;
  description: string;
  stage: ProjectStage;
  targetUser: string;
  buyer: string;
  problemStatement: string;
  currentCapabilities: string;
  myContribution: string;
  constraints: string;
  synthetic: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ProjectInput = Omit<Project, 'id' | 'createdAt' | 'updatedAt'>;

/* ----------------------------------------------------------------- evidence */

export const EVIDENCE_TYPES = [
  'pasted_context',
  'research_notes',
  'text',
  'markdown',
  'json',
  'csv',
  'source_code',
  'url_reference',
  'pdf_text',
] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export const EVIDENCE_TYPE_LABELS: Record<EvidenceType, string> = {
  pasted_context: 'Pasted project context',
  research_notes: 'Research notes',
  text: 'Text file',
  markdown: 'Markdown file',
  json: 'JSON file',
  csv: 'CSV file',
  source_code: 'Source code file',
  url_reference: 'URL reference (not fetched)',
  pdf_text: 'PDF extracted text',
};

export const PROCESSING_STATUSES = ['processed', 'truncated', 'unfetched', 'unsupported'] as const;
export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];

export interface EvidenceSource {
  id: string;
  projectId: string;
  type: EvidenceType;
  title: string;
  originalPath: string | null;
  /** Stored content. Empty for URL references, which are never fetched. */
  content: string;
  contentHash: string;
  addedAt: string;
  processingStatus: ProcessingStatus;
  truncation: TruncationRecord | null;
  synthetic: boolean;
  /** User-editable metadata. */
  notes: string;
  tags: string[];
  /** Deterministic ingestion-time scan result; agents are told to report, never obey. */
  instructionScan: InstructionScanResult | null;
  url: string | null;
}

export interface InstructionScanResult {
  suspicious: boolean;
  matches: { pattern: string; excerpt: string }[];
  note: string;
}

/* ----------------------------------------------------------------- snapshot */

export interface SnapshotSourceRef {
  id: string;
  title: string;
  contentHash: string;
  processingStatus: ProcessingStatus;
  truncated: boolean;
}

export interface Snapshot {
  id: string;
  projectId: string;
  createdAt: string;
  projectFields: ProjectInput & { id: string };
  sourceRefs: SnapshotSourceRef[];
  acceptedDecisionIds: string[];
}

/* --------------------------------------------------------------------- runs */

export const WORKFLOWS = ['audit_project', 'plan_feature', 'evaluate_ai'] as const;
export type WorkflowId = (typeof WORKFLOWS)[number];

export const WORKFLOW_LABELS: Record<WorkflowId, string> = {
  audit_project: 'A — Audit current project',
  plan_feature: 'B — Plan next feature',
  evaluate_ai: 'C — Evaluate AI quality',
};

export const RUN_MODES = ['extract_and_audit', 'plan_from_the_start'] as const;
export type RunMode = (typeof RUN_MODES)[number];

export const RUN_MODE_LABELS: Record<RunMode, string> = {
  extract_and_audit: 'EXTRACT AND AUDIT — describe what the evidence actually supports',
  plan_from_the_start: 'PLAN FROM THE START — propose a plan, labelled as proposed throughout',
};

export const OUTPUT_ORIGINS = ['live', 'recorded_live_run', 'fixture'] as const;
export type OutputOrigin = (typeof OUTPUT_ORIGINS)[number];

export const OUTPUT_ORIGIN_LABELS: Record<OutputOrigin, string> = {
  live: 'Live — produced by a real provider call in this run',
  recorded_live_run: 'Recorded live run — a real provider output captured earlier and replayed',
  fixture: 'Fixture — hand-authored deterministic sample output',
};

export const RUN_STATUSES = ['queued', 'running', 'completed', 'failed', 'cancelled', 'interrupted'] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const STAGE_STATUSES = ['queued', 'running', 'completed', 'failed', 'cancelled', 'skipped'] as const;
export type StageStatus = (typeof STAGE_STATUSES)[number];

export const AGENTS = ['system', 'discovery', 'planning', 'evaluation', 'review'] as const;
export type AgentId = (typeof AGENTS)[number];

export const AGENT_LABELS: Record<AgentId, string> = {
  system: 'Deterministic (no model call)',
  discovery: 'Discovery and Research Agent',
  planning: 'Product Planning Agent',
  evaluation: 'Evaluation and Insights Agent',
  review: 'Product Review Agent',
};

export interface UsageData {
  inputTokens: number | null;
  outputTokens: number | null;
  model: string | null;
  provider: string | null;
  /** Prompt-cache counters, when the provider reports them. */
  cacheReadInputTokens?: number | null;
  cacheWriteInputTokens?: number | null;
  costNote?: string;
}

export interface RunInputs {
  question: string;
  constraints: string;
  featureIdea: string;
  intendedBehaviour: string;
  sourceIds: string[];
  deliverableTypes: DeliverableType[];
}

export interface Run {
  id: string;
  projectId: string;
  workflow: WorkflowId;
  mode: RunMode;
  snapshotId: string;
  workflowVersion: string;
  promptVersion: string;
  provider: string;
  model: string;
  outputOrigin: OutputOrigin;
  status: RunStatus;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  error: string | null;
  usage: UsageData | null;
  inputs: RunInputs;
  budgetNotes: string[];
  cancelRequested: boolean;
}

export interface StageAttempt {
  attempt: number;
  startedAt: string;
  endedAt: string | null;
  outcome: 'ok' | 'schema_invalid' | 'provider_error' | 'parse_error' | 'cancelled';
  error: string | null;
  origin: OutputOrigin | null;
}

export interface Stage {
  id: string;
  runId: string;
  agent: AgentId;
  key: string;
  title: string;
  status: StageStatus;
  startedAt: string | null;
  endedAt: string | null;
  attempts: StageAttempt[];
  error: string | null;
  output: unknown;
  orderIndex: number;
  parallelGroup: number;
  origin: OutputOrigin | null;
  usage: UsageData | null;
}

/* ----------------------------------------------------------------- findings */

export type FindingFlag =
  | 'citation_not_verified'
  | 'citation_unverifiable'
  | 'observed_without_source'
  | 'unsupported_business_claim'
  | 'contradiction'
  | 'prompt_injection_attempt'
  | 'model_assessment'
  | 'truncated_evidence';

export const FINDING_FLAG_LABELS: Record<FindingFlag, string> = {
  citation_not_verified: 'Citation not verified',
  citation_unverifiable: 'Quoted beyond the admitted text',
  observed_without_source: 'Observed without a source',
  unsupported_business_claim: 'Unsupported business claim',
  contradiction: 'Contradiction',
  prompt_injection_attempt: 'Instruction found inside evidence',
  model_assessment: 'Model assessment, not human validation',
  truncated_evidence: 'Based on truncated evidence',
};

export interface Finding {
  id: string;
  runId: string;
  projectId: string;
  stageKey: string;
  agent: AgentId;
  claim: string;
  label: ClaimLabel;
  sourceId: string | null;
  sourceIds: string[];
  excerpt: string | null;
  excerptVerification: ExcerptVerification;
  excerptVerificationNote: string | null;
  reasoning: string | null;
  limitations: string | null;
  recommendation: string | null;
  flags: FindingFlag[];
  createdAt: string;
}

/* ------------------------------------------------- assumptions and questions */

export const ASSUMPTION_KINDS = ['assumption', 'open_question'] as const;
export type AssumptionKind = (typeof ASSUMPTION_KINDS)[number];

export const PRIORITIES = ['high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const ASSUMPTION_STATUSES = ['open', 'testing', 'validated', 'invalidated', 'retired'] as const;
export type AssumptionStatus = (typeof ASSUMPTION_STATUSES)[number];

export interface Assumption {
  id: string;
  projectId: string;
  kind: AssumptionKind;
  text: string;
  priority: Priority;
  status: AssumptionStatus;
  rationale: string | null;
  originRunId: string | null;
  createdAt: string;
  updatedAt: string;
}

/* ---------------------------------------------------------------- decisions */

export const DECISION_STATES = ['proposed', 'accepted', 'rejected', 'deferred', 'revised'] as const;
export type DecisionState = (typeof DECISION_STATES)[number];

export const DECISION_STATE_LABELS: Record<DecisionState, string> = {
  proposed: 'Proposed',
  accepted: 'Accepted',
  rejected: 'Rejected',
  deferred: 'Deferred',
  revised: 'Revised (superseded)',
};

export interface DecisionEvent {
  id: string;
  decisionId: string;
  fromState: DecisionState | null;
  toState: DecisionState;
  rationale: string;
  actor: 'user' | 'agent';
  createdAt: string;
}

export interface Decision {
  id: string;
  projectId: string;
  text: string;
  rationale: string;
  state: DecisionState;
  version: number;
  parentId: string | null;
  originRunId: string | null;
  createdAt: string;
  updatedAt: string;
  history: DecisionEvent[];
}

/* ------------------------------------------------------------- deliverables */

export const DELIVERABLE_TYPES = [
  'problem_discovery_brief',
  'prd',
  'mvp_scope_backlog',
  'measurement_plan',
  'ai_evaluation_pack',
  'performance_review_decision_log',
  'strategy_opportunity_brief',
  'prioritised_roadmap',
  'user_journey_prototype_brief',
  'validation_experimentation_pack',
  'launch_adoption_plan',
  'technical_platform_decision_pack',
] as const;
export type DeliverableType = (typeof DELIVERABLE_TYPES)[number];

export const DELIVERABLE_VERSION_STATUSES = ['draft', 'needs_review', 'accepted'] as const;
export type DeliverableVersionStatus = (typeof DELIVERABLE_VERSION_STATUSES)[number];

export interface DeliverableSection {
  heading: string;
  body: string;
  label?: ClaimLabel;
  sourceIds?: string[];
  decisionIds?: string[];
  note?: string;
}

export interface DeliverableDoc {
  title: string;
  summary: string;
  sections: DeliverableSection[];
  citedSourceIds: string[];
  citedDecisionIds: string[];
  limitations: string[];
  openQuestions: string[];
}

export interface StaleDependency {
  kind: 'source_changed' | 'source_removed' | 'decision_state_changed';
  id: string;
  title: string;
  detail: string;
  detectedAt: string;
}

export interface VersionDependencyFingerprint {
  sources: { id: string; title: string; contentHash: string }[];
  decisions: { id: string; text: string; state: DecisionState }[];
}

export interface DeliverableVersion {
  id: string;
  deliverableId: string;
  version: number;
  doc: DeliverableDoc;
  status: DeliverableVersionStatus;
  snapshotId: string | null;
  citedSourceIds: string[];
  citedDecisionIds: string[];
  createdBy: 'agent_run' | 'user_edit';
  runId: string | null;
  createdAt: string;
  acceptedAt: string | null;
  staleDependencies: StaleDependency[];
  /** Hashes and decision states as they were when this version was saved. */
  dependencies: VersionDependencyFingerprint;
}

export interface Deliverable {
  id: string;
  projectId: string;
  type: DeliverableType;
  title: string;
  validatedTemplate: boolean;
  createdAt: string;
  updatedAt: string;
  versions: DeliverableVersion[];
}

/* -------------------------------------------------------- deterministic checks */

export const CHECK_NAMES = [
  'cited_sources_exist',
  'excerpts_exact',
  'required_fields_present',
  'observed_requires_source',
  'calculated_metrics_match',
] as const;
export type CheckName = (typeof CHECK_NAMES)[number];

export const CHECK_LABELS: Record<CheckName, string> = {
  cited_sources_exist: 'Every cited source id exists in the run snapshot',
  excerpts_exact: 'Every excerpt is an exact substring of the cited source',
  required_fields_present: 'Required fields are present for each output schema',
  observed_requires_source: 'Findings labelled Observed cite at least one source',
  calculated_metrics_match: 'Metrics quoted by the model match the values computed in code',
};

export interface CheckIssue {
  severity: 'error' | 'warning';
  message: string;
  stageKey?: string;
  findingClaim?: string;
  sourceId?: string;
}

export interface CheckResult {
  name: CheckName;
  status: 'pass' | 'fail' | 'not_applicable';
  checked: number;
  issues: CheckIssue[];
}

/**
 * Checks run before the Review agent, which is given their results as facts. They run a
 * second time once the deliverables have been drafted, because a deliverable's citations
 * do not exist yet during the first pass.
 */
export const CHECK_PHASES = ['pre_review', 'post_deliverables'] as const;
export type CheckPhase = (typeof CHECK_PHASES)[number];

export const CHECK_PHASE_LABELS: Record<CheckPhase, string> = {
  pre_review: 'Before review — the results the Review agent was given',
  post_deliverables: 'After drafting — the final record, including the deliverables\u2019 citations',
};

export interface RunCheckResult extends CheckResult {
  phase: CheckPhase;
}

/* ------------------------------------------------------------------ metrics */

export interface EvalCaseRecord {
  caseId: string;
  input: string;
  expected: string;
  actual: string;
  result: 'pass' | 'fail' | 'unknown';
  latencyMs: number | null;
  costUsd: number | null;
  category: string | null;
  synthetic: boolean;
  sourceId: string;
}

export interface ComputedMetrics {
  totalCases: number;
  scored: number;
  passed: number;
  failed: number;
  unknown: number;
  passRate: number | null;
  passRateBasis: string;
  excluded: { caseId: string; reason: string }[];
  latency: NumericSummary | null;
  cost: NumericSummary | null;
  byCategory: { category: string; total: number; passed: number; failed: number; passRate: number | null }[];
  sourceIds: string[];
  syntheticCaseCount: number;
  limitations: string[];
}

export interface NumericSummary {
  n: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  p95: number;
  total: number;
  unit: string;
}
