import type { DeliverableType, WorkflowId } from './domain';

/**
 * All deliverable types share one document model and differ only by prompt configuration
 * and section schema. Types 1-6 are implemented in depth. Types 7-12 ship as configured
 * templates and are flagged "template, not validated" everywhere in the UI.
 */
export interface DeliverableSectionSpec {
  heading: string;
  guidance: string;
  /** When true the section must name what is missing rather than fill a gap. */
  gapsOnly?: boolean;
}

export interface DeliverableConfig {
  type: DeliverableType;
  label: string;
  purpose: string;
  validated: boolean;
  workflows: WorkflowId[];
  sections: DeliverableSectionSpec[];
  rules: string[];
}

const SHARED_RULES = [
  'Label every substantive claim with a claim label and cite the evidence source ids you used.',
  'Keep implemented behaviour and proposed behaviour in separate sections or clearly marked paragraphs.',
  'Do not invent effort estimates, deadlines, adoption figures or business outcomes.',
  'Where evidence is missing, say so in the limitations or open questions, and do not fill the gap.',
];

export const DELIVERABLE_CONFIGS: Record<DeliverableType, DeliverableConfig> = {
  problem_discovery_brief: {
    type: 'problem_discovery_brief',
    label: 'Problem and discovery brief',
    purpose: 'States the problem, who has it, what the evidence supports, and what still needs testing.',
    validated: true,
    workflows: ['audit_project', 'plan_feature'],
    sections: [
      { heading: 'Problem statement', guidance: 'One paragraph. Label it and cite sources. If the problem is only asserted by the project owner, label it Reported.' },
      { heading: 'Target user and buyer', guidance: 'Separate the user from the buyer. Use Unknown where evidence is absent.' },
      { heading: 'What the evidence supports', guidance: 'Bullet list of claims with labels and source ids. Observed claims must quote an exact excerpt.' },
      { heading: 'Existing alternatives', guidance: 'What people do today according to the evidence. No market sizing.' },
      { heading: 'Assumptions to test', guidance: 'Prioritised. Each assumption states how it could be tested.' },
      { heading: 'Evidence gaps', guidance: 'What is missing, and what decision each gap blocks.', gapsOnly: true },
    ],
    rules: [
      ...SHARED_RULES,
      'Never invent customer interviews, quotations, adoption or willingness to pay.',
      'Public discussion of a problem does not prove demand for this product. State this where relevant.',
      'External research was not performed. Say so wherever it limits the findings.',
    ],
  },
  prd: {
    type: 'prd',
    label: 'Product requirements document',
    purpose: 'Requirements, behaviour and acceptance criteria for the recommended scope.',
    validated: true,
    workflows: ['plan_feature', 'audit_project'],
    sections: [
      { heading: 'Context and problem', guidance: 'Short. Cite the accepted project record and evidence.' },
      { heading: 'Current behaviour versus proposed behaviour', guidance: 'Two explicit lists. Nothing proposed may appear as current.' },
      { heading: 'Requirements', guidance: 'Numbered, each with a priority (must/should/could) and testable acceptance criteria.' },
      { heading: 'User journey', guidance: 'Steps with the user goal and the system behaviour. Label every step Proposed unless evidence shows it exists.' },
      { heading: 'Out of scope', guidance: 'Explicit exclusions.' },
      { heading: 'Dependencies and input needed', guidance: 'Name the discipline (engineering, design, commercial, legal, data) and the question for each.' },
      { heading: 'Open questions', guidance: 'Unresolved items that affect the requirements.', gapsOnly: true },
    ],
    rules: [...SHARED_RULES, 'Flag where engineering, design or commercial input is required rather than assuming an answer.'],
  },
  mvp_scope_backlog: {
    type: 'mvp_scope_backlog',
    label: 'MVP scope and backlog',
    purpose: 'The smallest scope that tests the riskiest assumption, with a prioritised backlog.',
    validated: true,
    workflows: ['plan_feature', 'audit_project'],
    sections: [
      { heading: 'MVP objective', guidance: 'What this MVP is meant to learn or prove.' },
      { heading: 'In scope', guidance: 'Short list with the reason each item is needed for the objective.' },
      { heading: 'Out of scope for now', guidance: 'Named exclusions with the rationale.' },
      { heading: 'Backlog', guidance: 'Prioritised items with priority rationale and dependencies. No effort estimates and no dates.' },
      { heading: 'Acceptance criteria', guidance: 'Testable criteria for the MVP as a whole.' },
      { heading: 'Risks and sequencing notes', guidance: 'Dependencies and ordering constraints that follow from the evidence.' },
    ],
    rules: [...SHARED_RULES, 'Do not assign story points, days or sprint counts. Sequencing may be described without duration.'],
  },
  measurement_plan: {
    type: 'measurement_plan',
    label: 'Measurement and instrumentation plan',
    purpose: 'What to measure, how it would be instrumented, and what would count as success.',
    validated: true,
    workflows: ['plan_feature', 'evaluate_ai', 'audit_project'],
    sections: [
      { heading: 'Decisions these measures support', guidance: 'Each measure must serve a decision. Say which.' },
      { heading: 'Primary measures', guidance: 'Definition, unit, data source, and how it would be instrumented.' },
      { heading: 'Guardrail measures', guidance: 'What must not get worse, including latency, cost and failure rates where relevant.' },
      { heading: 'Instrumentation required', guidance: 'Events, properties and storage needed. Note where none exists today.' },
      { heading: 'Baselines', guidance: 'Known baselines with sources. Where none exist, state Unknown; do not estimate.' },
      { heading: 'Review cadence and owner', guidance: 'Who reads this and when. Mark ownership as requiring confirmation if the evidence does not name an owner.' },
      { heading: 'Limitations', guidance: 'What this plan cannot tell you.', gapsOnly: true },
    ],
    rules: [...SHARED_RULES, 'Never state a baseline, target or improvement figure that is not in the evidence.'],
  },
  ai_evaluation_pack: {
    type: 'ai_evaluation_pack',
    label: 'AI evaluation and operational-readiness pack',
    purpose: 'Intended behaviour, evaluation coverage, scoring rubric, failure categories and release criteria.',
    validated: true,
    workflows: ['evaluate_ai', 'audit_project'],
    sections: [
      { heading: 'Intended AI behaviour', guidance: 'What the feature must do, must not do, and how it should behave when it cannot answer.' },
      { heading: 'Evaluation coverage', guidance: 'Dimension by dimension: covered, partial, missing or unknown, with case ids or source ids.' },
      { heading: 'Scoring rubric', guidance: 'Criterion, scale, scoring guidance, and whether it can be automated.' },
      { heading: 'Results', guidance: 'Only the metrics computed in code. If no results were supplied, say that no score exists and why.' },
      { heading: 'Failure categories', guidance: 'Model-assessed categories with severity and case ids. Label them as model assessments.' },
      { heading: 'Proposed additional cases', guidance: 'Label every proposed case synthetic.' },
      { heading: 'Quality, latency and cost considerations', guidance: 'Use only supplied values; otherwise say what is not measured.' },
      { heading: 'Readiness recommendation', guidance: 'Qualified, with the human sign-off this requires. Never present a model assessment as human validation.' },
      { heading: 'Limitations', guidance: 'Sample sizes, exclusions, synthetic data, missing dimensions.', gapsOnly: true },
    ],
    rules: [
      ...SHARED_RULES,
      'Designing an evaluation is different from running one. Be explicit about which this is.',
      'Missing results stay missing. Never estimate a score that was not calculated.',
      'Model-generated assessments must never be presented as human validation.',
      'Report sample sizes, exclusions and limitations.',
    ],
  },
  performance_review_decision_log: {
    type: 'performance_review_decision_log',
    label: 'Performance review and decision log',
    purpose: 'What was reviewed, what the checks found, which decisions are open, and what happens next.',
    validated: true,
    workflows: ['audit_project', 'plan_feature', 'evaluate_ai'],
    sections: [
      { heading: 'What was reviewed', guidance: 'Snapshot contents: project fields, source ids, accepted decisions. Note truncated sources.' },
      { heading: 'Deterministic check results', guidance: 'Report the check results exactly as supplied. Do not soften a failure.' },
      { heading: 'Required corrections', guidance: 'Factual errors and unverified citations, each with the correction needed.' },
      { heading: 'Differences of judgement', guidance: 'Reasonable disagreements, kept separate from factual errors.' },
      { heading: 'Decisions awaiting human review', guidance: 'List the proposed decisions and what each one commits to.' },
      { heading: 'Next actions', guidance: 'Concrete, each with the reason and the owner or the fact that the owner is unassigned.' },
      { heading: 'Accurate summary for interview or portfolio use', guidance: 'Factual. No invented outcomes, adoption or time savings.' },
    ],
    rules: [...SHARED_RULES, 'Separate factual errors from reasonable differences in judgement.', 'Do not approve output because it sounds convincing.'],
  },
  strategy_opportunity_brief: {
    type: 'strategy_opportunity_brief',
    label: 'Product strategy and opportunity brief',
    purpose: 'Where to play and why, based only on supplied evidence.',
    validated: false,
    workflows: ['audit_project', 'plan_feature'],
    sections: [
      { heading: 'Current position', guidance: 'What the evidence shows about today.' },
      { heading: 'Opportunity', guidance: 'Where the evidence suggests value. Label everything.' },
      { heading: 'Strategic options', guidance: 'Credible options with trade-offs and dependencies.' },
      { heading: 'Recommended direction', guidance: 'One recommendation with rationale and confidence.' },
      { heading: 'What would change this view', guidance: 'Evidence that would overturn the recommendation.', gapsOnly: true },
    ],
    rules: [...SHARED_RULES, 'No market sizing, no competitor claims and no financial projections unless they are in the evidence.'],
  },
  prioritised_roadmap: {
    type: 'prioritised_roadmap',
    label: 'Prioritised roadmap',
    purpose: 'Sequenced direction with the reason for the order.',
    validated: false,
    workflows: ['audit_project', 'plan_feature'],
    sections: [
      { heading: 'Sequencing rationale', guidance: 'Why this order, in terms of risk and dependency.' },
      { heading: 'Now', guidance: 'Items with rationale and dependencies. No dates.' },
      { heading: 'Next', guidance: 'Items with the condition that would promote them.' },
      { heading: 'Later or not yet', guidance: 'Items explicitly deferred and why.' },
      { heading: 'Dependencies and open questions', guidance: 'What must be resolved before the order can be trusted.', gapsOnly: true },
    ],
    rules: [...SHARED_RULES, 'No dates, quarters or durations. Order and preconditions only.'],
  },
  user_journey_prototype_brief: {
    type: 'user_journey_prototype_brief',
    label: 'User journey and prototype brief',
    purpose: 'The journey to prototype and what each step must prove.',
    validated: false,
    workflows: ['plan_feature'],
    sections: [
      { heading: 'Journey scope', guidance: 'Which journey, for which user, and why this one.' },
      { heading: 'Steps', guidance: 'User goal, system behaviour, and the state to design for each step.' },
      { heading: 'States to design', guidance: 'Empty, loading, partial, error, and the AI-uncertain state.' },
      { heading: 'What the prototype must test', guidance: 'The assumption each screen is there to test.' },
      { heading: 'Out of scope for the prototype', guidance: 'Explicit exclusions.' },
    ],
    rules: [...SHARED_RULES, 'Everything here is proposed. Do not describe a journey as existing.'],
  },
  validation_experimentation_pack: {
    type: 'validation_experimentation_pack',
    label: 'Validation or experimentation pack',
    purpose: 'How to test the riskiest assumptions without pretending results exist.',
    validated: false,
    workflows: ['plan_feature', 'evaluate_ai'],
    sections: [
      { heading: 'Assumptions ranked by risk', guidance: 'Highest risk first, with the reason it is risky.' },
      { heading: 'Validation approach per assumption', guidance: 'Method, what would count as support, what would count as refutation.' },
      { heading: 'Sample and data needs', guidance: 'Who or what data is needed. Note where none is available.' },
      { heading: 'Decision rules', guidance: 'What the team would do for each possible result, decided before running.' },
      { heading: 'Limitations', guidance: 'What these activities cannot establish.', gapsOnly: true },
    ],
    rules: [...SHARED_RULES, 'Designing a validation activity is not evidence. No predicted results.'],
  },
  launch_adoption_plan: {
    type: 'launch_adoption_plan',
    label: 'Launch and adoption plan',
    purpose: 'How a change would reach users, and how it would be checked after release.',
    validated: false,
    workflows: ['plan_feature'],
    sections: [
      { heading: 'Readiness gates', guidance: 'What must be true before release, including evaluation gates and human sign-off.' },
      { heading: 'Rollout approach', guidance: 'Stages and the audience at each stage. No dates.' },
      { heading: 'Support and failure handling', guidance: 'What happens when the AI behaviour is wrong in production.' },
      { heading: 'Post-release checks', guidance: 'What to watch and what would trigger a rollback.' },
      { heading: 'Open questions', guidance: 'Anything requiring commercial, legal or support input.', gapsOnly: true },
    ],
    rules: [...SHARED_RULES, 'No adoption targets, no time savings and no revenue claims.'],
  },
  technical_platform_decision_pack: {
    type: 'technical_platform_decision_pack',
    label: 'Technical and platform decision pack',
    purpose: 'A technical choice framed for a decision, with trade-offs and reversibility.',
    validated: false,
    workflows: ['audit_project', 'plan_feature'],
    sections: [
      { heading: 'Decision to be made', guidance: 'One sentence, with who decides.' },
      { heading: 'Options', guidance: 'Each with trade-offs, operational burden and reversibility.' },
      { heading: 'Evidence considered', guidance: 'Cite source ids. Mark where code was read as text and not executed.' },
      { heading: 'Recommendation', guidance: 'With rationale, confidence and the engineering input still required.' },
      { heading: 'Consequences and exit route', guidance: 'What this locks in and how it could be reversed.' },
    ],
    rules: [...SHARED_RULES, 'Code was read as text and never executed. Do not claim runtime behaviour was observed.'],
  },
};

export const DELIVERABLE_ORDER: DeliverableType[] = [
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
];

export function deliverableConfig(type: DeliverableType): DeliverableConfig {
  return DELIVERABLE_CONFIGS[type];
}

export function deliverablesForWorkflow(workflow: WorkflowId): DeliverableConfig[] {
  return DELIVERABLE_ORDER.map(deliverableConfig).filter((c) => c.workflows.includes(workflow));
}

/** Deliverables generated automatically at the end of each workflow run. */
export const WORKFLOW_DEFAULT_DELIVERABLES: Record<WorkflowId, DeliverableType[]> = {
  audit_project: ['problem_discovery_brief', 'ai_evaluation_pack', 'performance_review_decision_log'],
  plan_feature: ['prd', 'mvp_scope_backlog', 'measurement_plan'],
  evaluate_ai: ['ai_evaluation_pack', 'measurement_plan'],
};
