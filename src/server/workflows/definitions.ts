import type { DeliverableType, RunInputs, WorkflowId } from '../../shared/domain';
import type { StageSpec } from '../repos/runs';
import { deliverableConfig, WORKFLOW_DEFAULT_DELIVERABLES } from '../../shared/deliverables';

export interface WorkflowInputField {
  field: keyof RunInputs;
  label: string;
  help: string;
  required: boolean;
  multiline: boolean;
}

export interface WorkflowDescription {
  purpose: string;
  produces: string[];
  stageTitles: { key: string; title: string; agent: string; parallelWith?: string }[];
  inputFields: WorkflowInputField[];
  defaultDeliverables: DeliverableType[];
  labelling: string;
}

export interface WorkflowDefinition {
  id: WorkflowId;
  buildStages: (inputs: RunInputs) => StageSpec[];
  describe: () => WorkflowDescription;
}

function deliverableStages(inputs: RunInputs, startOrder: number, group: number): StageSpec[] {
  return inputs.deliverableTypes.map((type, index) => ({
    agent: 'planning' as const,
    key: `deliverable:${type}`,
    title: `Draft deliverable — ${deliverableConfig(type).label}`,
    orderIndex: startOrder + index,
    parallelGroup: group,
  }));
}

const auditProject: WorkflowDefinition = {
  id: 'audit_project',
  buildStages: (inputs) => [
    { agent: 'system', key: 'evidence_inventory', title: 'Evidence inventory (deterministic)', orderIndex: 0, parallelGroup: 0 },
    { agent: 'discovery', key: 'discovery', title: 'Discovery analysis', orderIndex: 1, parallelGroup: 1 },
    { agent: 'evaluation', key: 'evaluation_coverage', title: 'Evaluation coverage analysis', orderIndex: 2, parallelGroup: 1 },
    { agent: 'planning', key: 'planning', title: 'Planning recommendation', orderIndex: 3, parallelGroup: 2 },
    { agent: 'system', key: 'checks', title: 'Deterministic checks', orderIndex: 4, parallelGroup: 3 },
    { agent: 'review', key: 'review', title: 'Product review', orderIndex: 5, parallelGroup: 4 },
    ...deliverableStages(inputs, 6, 5),
  ],
  describe: () => ({
    purpose:
      'Work out what is actually known about an existing project: what is implemented, what is only proposed, what the evidence supports, and where the gaps are.',
    produces: [
      'Current-state summary with every claim labelled',
      'Evidence-backed findings with verified excerpts',
      'Evaluation coverage assessment (coverage and missing evidence only — no scores unless results were supplied)',
      'Planning recommendation separating implemented from proposed',
      'Deterministic check results',
      'Review findings, required corrections and proposed decisions for your review',
      'Draft deliverables',
    ],
    stageTitles: [
      { key: 'evidence_inventory', title: 'Evidence inventory', agent: 'Deterministic (no model call)' },
      { key: 'discovery', title: 'Discovery analysis', agent: 'Discovery and Research Agent', parallelWith: 'evaluation_coverage' },
      { key: 'evaluation_coverage', title: 'Evaluation coverage analysis', agent: 'Evaluation and Insights Agent', parallelWith: 'discovery' },
      { key: 'planning', title: 'Planning recommendation', agent: 'Product Planning Agent' },
      { key: 'checks', title: 'Deterministic checks', agent: 'Deterministic (no model call)' },
      { key: 'review', title: 'Product review', agent: 'Product Review Agent' },
    ],
    inputFields: [
      {
        field: 'question',
        label: 'What do you want this audit to answer?',
        help: 'Optional. Narrows the analysis. Leave blank for a general audit.',
        required: false,
        multiline: true,
      },
      {
        field: 'constraints',
        label: 'Constraints the agents must respect',
        help: 'Optional. Time, platform, data or commercial constraints that bound the recommendation.',
        required: false,
        multiline: true,
      },
    ],
    defaultDeliverables: WORKFLOW_DEFAULT_DELIVERABLES.audit_project,
    labelling:
      'Findings are labelled Observed, Reported, Inferred, Proposed or Unknown. Recommendations are always Proposed.',
  }),
};

const planFeature: WorkflowDefinition = {
  id: 'plan_feature',
  buildStages: (inputs) => [
    { agent: 'system', key: 'evidence_inventory', title: 'Evidence inventory (deterministic)', orderIndex: 0, parallelGroup: 0 },
    { agent: 'discovery', key: 'discovery', title: 'Problem framing', orderIndex: 1, parallelGroup: 1 },
    { agent: 'planning', key: 'planning', title: 'Options, scope and requirements', orderIndex: 2, parallelGroup: 2 },
    { agent: 'evaluation', key: 'evaluation_coverage', title: 'Measurement and validation plan', orderIndex: 3, parallelGroup: 3 },
    { agent: 'system', key: 'checks', title: 'Deterministic checks', orderIndex: 4, parallelGroup: 4 },
    { agent: 'review', key: 'review', title: 'Product review', orderIndex: 5, parallelGroup: 5 },
    ...deliverableStages(inputs, 6, 6),
  ],
  describe: () => ({
    purpose:
      'Turn a feature idea or user problem into a proposed plan: framing, options and trade-offs, recommended scope, journey, requirements and how it would be measured.',
    produces: [
      'Problem framing against the accepted project context',
      'Options with trade-offs and dependencies',
      'Recommended scope with acceptance criteria',
      'Proposed user journey',
      'PRD and MVP backlog drafts',
      'Measurement and validation plan',
      'Dependencies, open questions and proposed decisions',
    ],
    stageTitles: [
      { key: 'evidence_inventory', title: 'Evidence inventory', agent: 'Deterministic (no model call)' },
      { key: 'discovery', title: 'Problem framing', agent: 'Discovery and Research Agent' },
      { key: 'planning', title: 'Options, scope and requirements', agent: 'Product Planning Agent' },
      { key: 'evaluation_coverage', title: 'Measurement and validation plan', agent: 'Evaluation and Insights Agent' },
      { key: 'checks', title: 'Deterministic checks', agent: 'Deterministic (no model call)' },
      { key: 'review', title: 'Product review', agent: 'Product Review Agent' },
    ],
    inputFields: [
      {
        field: 'featureIdea',
        label: 'Feature idea or user problem',
        help: 'Required. The thing you want planned.',
        required: true,
        multiline: true,
      },
      {
        field: 'constraints',
        label: 'Constraints',
        help: 'Optional. What the plan must respect.',
        required: false,
        multiline: true,
      },
      {
        field: 'question',
        label: 'Specific question to answer',
        help: 'Optional. For example: is this worth doing before the evaluation gaps are closed?',
        required: false,
        multiline: true,
      },
    ],
    defaultDeliverables: WORKFLOW_DEFAULT_DELIVERABLES.plan_feature,
    labelling:
      'Everything this workflow produces is a PROPOSED PLAN. Nothing here describes behaviour that exists today unless it is cited from evidence and labelled Observed or Reported.',
  }),
};

const evaluateAi: WorkflowDefinition = {
  id: 'evaluate_ai',
  buildStages: (inputs) => [
    { agent: 'system', key: 'evidence_inventory', title: 'Evidence inventory (deterministic)', orderIndex: 0, parallelGroup: 0 },
    { agent: 'system', key: 'metrics', title: 'Metric computation (deterministic, in code)', orderIndex: 1, parallelGroup: 1 },
    { agent: 'evaluation', key: 'evaluation_design', title: 'Evaluation design and failure analysis', orderIndex: 2, parallelGroup: 2 },
    { agent: 'system', key: 'checks', title: 'Deterministic checks', orderIndex: 3, parallelGroup: 3 },
    { agent: 'review', key: 'review', title: 'Product review', orderIndex: 4, parallelGroup: 4 },
    ...deliverableStages(inputs, 5, 5),
  ],
  describe: () => ({
    purpose:
      'Assess whether an AI behaviour is evaluated well enough to be trusted: coverage, rubric, failure categories, the metrics that can actually be calculated, and what is still missing.',
    produces: [
      'Pass rates, counts and latency or cost summaries computed in code',
      'Coverage assessment against the intended behaviour',
      'Scoring rubric',
      'Failure categories with severity (model assessment, labelled as such)',
      'Proposed additional cases, labelled synthetic',
      'Release criteria requiring human sign-off',
      'A qualified readiness recommendation, with sample size and exclusions stated',
    ],
    stageTitles: [
      { key: 'evidence_inventory', title: 'Evidence inventory', agent: 'Deterministic (no model call)' },
      { key: 'metrics', title: 'Metric computation', agent: 'Deterministic (no model call)' },
      { key: 'evaluation_design', title: 'Evaluation design and failure analysis', agent: 'Evaluation and Insights Agent' },
      { key: 'checks', title: 'Deterministic checks', agent: 'Deterministic (no model call)' },
      { key: 'review', title: 'Product review', agent: 'Product Review Agent' },
    ],
    inputFields: [
      {
        field: 'intendedBehaviour',
        label: 'Intended AI behaviour',
        help: 'Required. What the feature must do, must not do, and how it should behave when it cannot answer.',
        required: true,
        multiline: true,
      },
      {
        field: 'question',
        label: 'Evaluation question',
        help: 'Optional. For example: is this ready for an internal pilot?',
        required: false,
        multiline: true,
      },
      {
        field: 'constraints',
        label: 'Operational constraints',
        help: 'Optional. Latency, cost or compliance limits that affect release criteria.',
        required: false,
        multiline: true,
      },
    ],
    defaultDeliverables: WORKFLOW_DEFAULT_DELIVERABLES.evaluate_ai,
    labelling:
      'Designing an evaluation is not running one. Every number shown is computed in code from supplied results; missing results stay missing.',
  }),
};

export const WORKFLOW_DEFINITIONS: Record<WorkflowId, WorkflowDefinition> = {
  audit_project: auditProject,
  plan_feature: planFeature,
  evaluate_ai: evaluateAi,
};
