import type { WorkflowId } from './domain';

/**
 * The synthetic demo project and the scenarios its hand-authored fixtures were written
 * for. In demo mode the setup screen pre-fills these so the replayed fixture matches the
 * inputs on screen; anything else in demo mode falls back to a composed sample that says
 * so plainly.
 */
export const DEMO_PROJECT_ID = 'prj_reviewflow_demo';

export interface DemoScenario {
  label: string;
  question: string;
  constraints: string;
  featureIdea: string;
  intendedBehaviour: string;
}

export const DEMO_SCENARIOS: Record<WorkflowId, DemoScenario> = {
  audit_project: {
    label: 'Audit ReviewFlow as it stands',
    question: 'Is ReviewFlow ready for an external pilot, and what is actually implemented?',
    constraints: 'One part-time engineer. Internal test only, no customer data.',
    featureIdea: '',
    intendedBehaviour: '',
  },
  plan_feature: {
    label: 'Plan quotation verification for reviewer notes',
    question: 'Is this worth doing before the wider evaluation gaps are closed?',
    constraints:
      'One part-time engineer. Review latency must stay under three seconds for a 10-page document. No real customer data may be used.',
    featureIdea:
      'Verify every quotation in a reviewer note against the source document, and show the reviewer which quotations could not be verified.',
    intendedBehaviour: '',
  },
  evaluate_ai: {
    label: 'Evaluate the reviewer-note behaviour',
    question: 'Is the reviewer-note behaviour evaluated well enough to support an internal pilot?',
    constraints: 'Review latency must stay under three seconds for a 10-page document. Cost per review should stay below one cent.',
    featureIdea: '',
    intendedBehaviour:
      'ReviewFlow must identify clauses belonging to the six covered obligation types in a single contract, quote the relevant text verbatim, and draft a three-part reviewer note. It must not quote text that is not in the document, must disclose when a document was truncated, and must refuse to review a document that is not a contract.',
  },
};

export function demoScenario(projectId: string, workflow: WorkflowId): DemoScenario | null {
  return projectId === DEMO_PROJECT_ID ? DEMO_SCENARIOS[workflow] : null;
}
