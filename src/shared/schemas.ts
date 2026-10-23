import { z } from 'zod';
import { CLAIM_LABELS } from './claims';

/**
 * Runtime schemas for every structured agent output. A stage output is only persisted
 * after it validates here; a failure is a recorded attempt and triggers a bounded retry.
 */

export const claimLabelSchema = z.enum(CLAIM_LABELS);

export const findingSchema = z.object({
  claim: z.string().min(3),
  label: claimLabelSchema,
  sourceIds: z.array(z.string()).default([]),
  excerpt: z.string().nullable().default(null),
  reasoning: z.string().nullable().default(null),
  limitations: z.string().nullable().default(null),
  recommendation: z.string().nullable().default(null),
});
export type FindingDraft = z.infer<typeof findingSchema>;

const stringList = z.array(z.string()).default([]);

export const evidenceInventorySchema = z.object({
  sourceCount: z.number(),
  byType: z.array(z.object({ type: z.string(), count: z.number() })),
  truncated: z.array(z.object({ sourceId: z.string(), note: z.string() })),
  unfetched: z.array(z.object({ sourceId: z.string(), url: z.string() })),
  unsupported: z.array(z.object({ sourceId: z.string(), note: z.string() })),
  syntheticSourceIds: stringList,
  instructionScanHits: z.array(
    z.object({ sourceId: z.string(), note: z.string(), excerpt: z.string() }),
  ),
  totalCharsAdmitted: z.number(),
  charsOmitted: z.number(),
  notes: stringList,
});
export type EvidenceInventory = z.infer<typeof evidenceInventorySchema>;

export const discoverySchema = z.object({
  summary: z.string().min(10),
  targetUser: z.object({ statement: z.string(), label: claimLabelSchema, sourceIds: stringList }),
  buyer: z.object({ statement: z.string(), label: claimLabelSchema, sourceIds: stringList }),
  problem: z.object({ statement: z.string(), label: claimLabelSchema, sourceIds: stringList }),
  existingAlternatives: z
    .array(
      z.object({
        name: z.string(),
        note: z.string(),
        label: claimLabelSchema,
        sourceIds: stringList,
      }),
    )
    .default([]),
  findings: z.array(findingSchema).min(1),
  assumptions: z
    .array(
      z.object({
        text: z.string(),
        priority: z.enum(['high', 'medium', 'low']),
        rationale: z.string().nullable().default(null),
        howToTest: z.string().nullable().default(null),
      }),
    )
    .default([]),
  openQuestions: z
    .array(z.object({ text: z.string(), priority: z.enum(['high', 'medium', 'low']) }))
    .default([]),
  contradictions: z
    .array(z.object({ description: z.string(), sourceIds: stringList }))
    .default([]),
  missingEvidence: stringList,
  proposedActivities: z
    .array(z.object({ activity: z.string(), purpose: z.string(), wouldResolve: stringList }))
    .default([]),
  instructionAttempts: z
    .array(z.object({ sourceId: z.string(), instruction: z.string(), actionTaken: z.string() }))
    .default([]),
  limitations: stringList,
  externalResearchNote: z.string(),
});
export type DiscoveryOutput = z.infer<typeof discoverySchema>;

export const evaluationCoverageSchema = z.object({
  summary: z.string().min(10),
  resultsSupplied: z.boolean(),
  coverage: z
    .array(
      z.object({
        dimension: z.string(),
        status: z.enum(['covered', 'partial', 'missing', 'unknown']),
        note: z.string(),
        sourceIds: stringList,
      }),
    )
    .min(1),
  missingEvaluationEvidence: stringList,
  failureCategories: z
    .array(
      z.object({
        name: z.string(),
        description: z.string(),
        severity: z.enum(['high', 'medium', 'low']),
        caseIds: stringList,
        sourceIds: stringList,
        modelAssessment: z.literal(true).default(true),
      }),
    )
    .default([]),
  proposedCases: z
    .array(
      z.object({
        input: z.string(),
        expectation: z.string(),
        rationale: z.string(),
        synthetic: z.literal(true).default(true),
      }),
    )
    .default([]),
  qualityLatencyCost: stringList,
  readiness: z.object({
    recommendation: z.string(),
    qualifications: stringList,
    requiresHumanSignoff: z.boolean().default(true),
  }),
  findings: z.array(findingSchema).default([]),
  limitations: stringList,
});
export type EvaluationCoverageOutput = z.infer<typeof evaluationCoverageSchema>;

export const planningSchema = z.object({
  summary: z.string().min(10),
  implementedVsProposed: z.object({
    implemented: z.array(z.object({ item: z.string(), sourceIds: stringList, label: claimLabelSchema })).default([]),
    proposed: z.array(z.object({ item: z.string(), sourceIds: stringList })).default([]),
    unclear: z.array(z.object({ item: z.string(), whyUnclear: z.string(), sourceIds: stringList })).default([]),
  }),
  options: z
    .array(
      z.object({
        name: z.string(),
        description: z.string(),
        pros: stringList,
        cons: stringList,
        dependencies: stringList,
        sourceIds: stringList,
      }),
    )
    .min(1),
  recommendation: z.object({
    option: z.string(),
    rationale: z.string(),
    tradeoffs: stringList,
    confidence: z.enum(['high', 'medium', 'low']),
  }),
  mvpScope: z.object({
    inScope: stringList,
    outOfScope: stringList,
    acceptanceCriteria: stringList,
  }),
  requirements: z
    .array(
      z.object({
        ref: z.string(),
        title: z.string(),
        statement: z.string(),
        priority: z.enum(['must', 'should', 'could', 'wont']),
        acceptanceCriteria: stringList,
        sourceIds: stringList,
        label: claimLabelSchema,
      }),
    )
    .default([]),
  roadmap: z
    .array(
      z.object({
        horizon: z.string(),
        items: z.array(z.object({ title: z.string(), rationale: z.string(), dependsOn: stringList })).default([]),
      }),
    )
    .default([]),
  userJourney: z
    .array(z.object({ step: z.string(), userGoal: z.string(), systemBehaviour: z.string(), label: claimLabelSchema }))
    .default([]),
  proposedDecisions: z.array(z.object({ text: z.string(), rationale: z.string() })).default([]),
  inputNeeded: z
    .array(z.object({ discipline: z.enum(['engineering', 'design', 'commercial', 'legal', 'data']), question: z.string() }))
    .default([]),
  dependencies: stringList,
  risks: z.array(z.object({ risk: z.string(), mitigation: z.string() })).default([]),
  openQuestions: stringList,
  findings: z.array(findingSchema).default([]),
  limitations: stringList,
});
export type PlanningOutput = z.infer<typeof planningSchema>;

export const evaluationDesignSchema = z.object({
  summary: z.string().min(10),
  behaviourSpec: z.object({
    intended: z.string(),
    mustNotDo: stringList,
    edgeCases: stringList,
    refusalBehaviour: z.string().nullable().default(null),
  }),
  rubric: z
    .array(
      z.object({
        criterion: z.string(),
        description: z.string(),
        scale: z.string(),
        scoringGuidance: z.string(),
        automatable: z.boolean(),
      }),
    )
    .min(1),
  coverage: z
    .array(
      z.object({
        dimension: z.string(),
        status: z.enum(['covered', 'partial', 'missing', 'unknown']),
        note: z.string(),
        caseIds: stringList,
      }),
    )
    .min(1),
  failureCategories: z
    .array(
      z.object({
        name: z.string(),
        description: z.string(),
        severity: z.enum(['high', 'medium', 'low']),
        caseIds: stringList,
        modelAssessment: z.literal(true).default(true),
      }),
    )
    .default([]),
  proposedCases: z
    .array(
      z.object({
        input: z.string(),
        expectation: z.string(),
        rationale: z.string(),
        synthetic: z.literal(true).default(true),
      }),
    )
    .default([]),
  releaseCriteria: z
    .array(
      z.object({
        criterion: z.string(),
        threshold: z.string(),
        rationale: z.string(),
        requiresHumanSignoff: z.boolean().default(true),
      }),
    )
    .default([]),
  missingEvidence: stringList,
  qualityLatencyCost: stringList,
  readiness: z.object({
    recommendation: z.string(),
    qualifications: stringList,
    requiresHumanSignoff: z.boolean().default(true),
  }),
  /** Narrative only. Every number the UI shows is computed in code. */
  resultsNarrative: z.string().nullable().default(null),
  metricsQuoted: z
    .array(z.object({ name: z.string(), value: z.number(), unit: z.string().nullable().default(null) }))
    .default([]),
  findings: z.array(findingSchema).default([]),
  limitations: stringList,
});
export type EvaluationDesignOutput = z.infer<typeof evaluationDesignSchema>;

export const reviewSchema = z.object({
  decisionSummary: z.string().min(10),
  factualErrors: z
    .array(
      z.object({
        issue: z.string(),
        where: z.string(),
        correction: z.string(),
        severity: z.enum(['high', 'medium', 'low']),
        sourceIds: stringList,
      }),
    )
    .default([]),
  judgementDifferences: z.array(z.object({ issue: z.string(), where: z.string(), note: z.string() })).default([]),
  unsupportedClaims: z
    .array(z.object({ claim: z.string(), where: z.string(), why: z.string(), sourceIds: stringList }))
    .default([]),
  contradictions: z.array(z.object({ description: z.string(), sourceIds: stringList })).default([]),
  ambiguousOwnership: z.array(z.object({ item: z.string(), whoShouldDecide: z.string() })).default([]),
  consistencyChecks: z
    .array(
      z.object({
        area: z.string(),
        status: z.enum(['consistent', 'inconsistent', 'cannot_tell']),
        note: z.string(),
      }),
    )
    .min(1),
  requiredCorrections: stringList,
  unresolvedQuestions: stringList,
  proposedNextActions: z
    .array(z.object({ action: z.string(), why: z.string(), owner: z.string().nullable().default(null) }))
    .default([]),
  instructionAttempts: z
    .array(z.object({ sourceId: z.string(), instruction: z.string(), actionTaken: z.string() }))
    .default([]),
  decisionsRequiringHuman: stringList,
  portfolioSummary: z.string(),
  recommendation: z.enum(['accept_with_corrections', 'needs_human_review', 'do_not_use']),
  findings: z.array(findingSchema).default([]),
  limitations: stringList,
});
export type ReviewOutput = z.infer<typeof reviewSchema>;

export const deliverableDocSchema = z.object({
  title: z.string().min(3),
  summary: z.string().min(10),
  sections: z
    .array(
      z.object({
        heading: z.string().min(2),
        body: z.string().min(1),
        label: claimLabelSchema.optional(),
        sourceIds: stringList.optional(),
        decisionIds: stringList.optional(),
        note: z.string().optional(),
      }),
    )
    .min(1),
  citedSourceIds: stringList,
  citedDecisionIds: stringList,
  limitations: stringList,
  openQuestions: stringList,
});
export type DeliverableDocOutput = z.infer<typeof deliverableDocSchema>;

export const STAGE_SCHEMAS = {
  evidence_inventory: evidenceInventorySchema,
  discovery: discoverySchema,
  evaluation_coverage: evaluationCoverageSchema,
  evaluation_design: evaluationDesignSchema,
  planning: planningSchema,
  review: reviewSchema,
  deliverable: deliverableDocSchema,
} as const;

export type StageSchemaKey = keyof typeof STAGE_SCHEMAS;

export interface ValidationFailure {
  path: string;
  message: string;
}

export function validateStageOutput(
  key: StageSchemaKey,
  value: unknown,
): { ok: true; data: unknown } | { ok: false; failures: ValidationFailure[] } {
  const schema = STAGE_SCHEMAS[key];
  const parsed = schema.safeParse(value);
  if (parsed.success) return { ok: true, data: parsed.data };
  return {
    ok: false,
    failures: parsed.error.issues.map((issue) => ({
      path: issue.path.join('.') || '(root)',
      message: issue.message,
    })),
  };
}
