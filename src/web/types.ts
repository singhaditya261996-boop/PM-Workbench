/**
 * Response shapes for the API. Types are imported from the server and shared modules so
 * the client cannot drift from the real payloads; these are type-only imports and are
 * erased from the browser bundle.
 */
import type { ClaimLabelDefinition } from '@shared/claims';
import type { DeliverableConfig } from '@shared/deliverables';
import type {
  AgentId,
  Assumption,
  CheckResult,
  RunCheckResult,
  ComputedMetrics,
  Decision,
  Deliverable,
  DeliverableType,
  DeliverableVersion,
  EvalCaseRecord,
  EvidenceSource,
  Finding,
  OutputOrigin,
  Project,
  Run,
  RunMode,
  Snapshot,
  Stage,
  WorkflowId,
} from '@shared/domain';
import type { BudgetConfig } from '@shared/budget';
import type { Overview } from '../server/overview';
import type { WorkflowDescription } from '../server/workflows/definitions';
import type { EvidenceUsage } from '../server/repos/evidence';
import type { RunVersionRef } from '../server/repos/deliverables';

export type {
  Assumption,
  CheckResult,
  RunCheckResult,
  ComputedMetrics,
  Decision,
  Deliverable,
  DeliverableType,
  DeliverableVersion,
  EvalCaseRecord,
  EvidenceSource,
  EvidenceUsage,
  Finding,
  Overview,
  OutputOrigin,
  Project,
  Run,
  RunMode,
  Snapshot,
  Stage,
  WorkflowId,
};

export interface Meta {
  mode: 'demo' | 'live';
  model: string;
  provider: string;
  workflowVersion: string;
  promptVersion: string;
  budget: BudgetConfig;
  claimLabels: ClaimLabelDefinition[];
  permissions: { may: string[]; mayNot: string[]; evidenceRules: string[] };
  deliverables: DeliverableConfig[];
  workflowDefaultDeliverables: Record<WorkflowId, DeliverableType[]>;
  workflows: ({ id: WorkflowId; label: string } & WorkflowDescription)[];
  modes: { id: RunMode; label: string }[];
  stages: { id: Project['stage']; label: string }[];
  agentLabels: Record<AgentId, string>;
  outputOriginLabels: Record<OutputOrigin, string>;
}

export interface ProjectsResponse {
  projects: (Project & { evidenceCount: number })[];
}

export interface EvidenceResponse {
  sources: (EvidenceSource & { usage: EvidenceUsage })[];
  budget: BudgetConfig;
}

export interface RunSummary extends Run {
  running: boolean;
  stageSummary: { key: string; title: string; status: Stage['status']; agent: AgentId; origin: OutputOrigin | null }[];
}

export interface RunDetail {
  run: Run;
  stages: Stage[];
  findings: Finding[];
  checks: RunCheckResult[];
  snapshot: Snapshot | null;
  metrics: { metrics: ComputedMetrics; cases: EvalCaseRecord[]; problems: string[] } | null;
  deliverableVersions: RunVersionRef[];
}
