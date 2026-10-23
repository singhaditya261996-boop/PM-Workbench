import { readFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PromptContext } from '../agents/prompts';
import { stageSchemaKey } from '../agents/prompts';
import { deliverableConfig } from '../../shared/deliverables';
import type { DeliverableType } from '../../shared/domain';

export const FIXTURE_ROOT = resolve('fixtures');

export function safeStageKey(stageKey: string): string {
  return stageKey.replace(/[:/]/gu, '__');
}

export interface RecordedRunFile {
  recordedAt: string;
  model: string;
  provider: string;
  workflow: string;
  projectId: string;
  stageKey: string;
  text: string;
  usage: { inputTokens: number | null; outputTokens: number | null } | null;
}

export function recordedPath(projectId: string, workflow: string, stageKey: string): string {
  return resolve(FIXTURE_ROOT, 'recorded', projectId, workflow, `${safeStageKey(stageKey)}.json`);
}

export function fixturePath(projectId: string, workflow: string, stageKey: string): string {
  const folder = projectId === 'prj_reviewflow_demo' ? 'reviewflow' : 'generic';
  return resolve(FIXTURE_ROOT, folder, workflow, `${safeStageKey(stageKey)}.json`);
}

export function readJsonFile<T>(path: string): T | null {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return null;
  }
}

/**
 * Deterministic sample output for a stage with no hand-authored fixture. It is honest by
 * construction: it states that no model call was made, claims nothing about the evidence,
 * and labels everything Unknown or Proposed.
 */
export function composeFixture(stageKey: string, ctx: PromptContext): unknown {
  const key = stageSchemaKey(stageKey);
  const sourceIds = ctx.sources.filter((s) => !s.excluded).map((s) => s.id);
  const firstSource = sourceIds[0] ?? null;
  const preamble =
    'Demo mode: this is a hand-authored deterministic sample, not agent work. No provider call was made, so nothing here was derived from the evidence.';

  switch (key) {
    case 'discovery':
      return {
        summary: `${preamble} Configure an API key and run again for an analysis of ${ctx.snapshot.projectFields.name}.`,
        targetUser: { statement: 'Not established without a provider call.', label: 'Unknown', sourceIds: [] },
        buyer: { statement: 'Not established without a provider call.', label: 'Unknown', sourceIds: [] },
        problem: { statement: 'Not established without a provider call.', label: 'Unknown', sourceIds: [] },
        existingAlternatives: [],
        findings: [
          {
            claim: 'This run produced sample output rather than analysis, because no provider is configured.',
            label: 'Unknown',
            sourceIds: [],
            excerpt: null,
            reasoning: null,
            limitations: 'Demo mode. No evidence was analysed.',
            recommendation: 'Set ANTHROPIC_API_KEY and run the workflow again.',
          },
        ],
        assumptions: [],
        openQuestions: [],
        contradictions: [],
        missingEvidence: ['Everything: no analysis was performed in demo mode for this project.'],
        proposedActivities: [],
        instructionAttempts: [],
        limitations: [preamble, `${sourceIds.length} source(s) were in scope but were not analysed.`],
        externalResearchNote:
          'No external research is performed in this version, and in demo mode no analysis of the supplied evidence was performed either.',
      };
    case 'evaluation_coverage':
      return {
        summary: preamble,
        resultsSupplied: Boolean(ctx.metrics && ctx.metrics.totalCases > 0),
        coverage: [
          {
            dimension: 'Not assessed',
            status: 'unknown',
            note: 'Demo mode: coverage was not assessed because no provider call was made.',
            sourceIds: [],
          },
        ],
        missingEvaluationEvidence: ['An assessment of evaluation coverage requires a provider call.'],
        failureCategories: [],
        proposedCases: [],
        qualityLatencyCost: ctx.metrics
          ? [`Metrics were computed in code from the supplied results: ${ctx.metrics.passRateBasis}.`]
          : ['No results were supplied, so no quality, latency or cost figures exist.'],
        readiness: {
          recommendation: 'No readiness judgement can be made from sample output.',
          qualifications: [preamble],
          requiresHumanSignoff: true,
        },
        findings: [],
        limitations: [preamble],
      };
    case 'evaluation_design':
      return {
        summary: preamble,
        behaviourSpec: {
          intended: ctx.inputs.intendedBehaviour || 'Not supplied.',
          mustNotDo: [],
          edgeCases: [],
          refusalBehaviour: null,
        },
        rubric: [
          {
            criterion: 'Not designed in demo mode',
            description: 'A rubric requires a provider call.',
            scale: 'n/a',
            scoringGuidance: 'n/a',
            automatable: false,
          },
        ],
        coverage: [
          { dimension: 'Not assessed', status: 'unknown', note: 'Demo mode sample output.', caseIds: [] },
        ],
        failureCategories: [],
        proposedCases: [],
        releaseCriteria: [],
        missingEvidence: ['An evaluation design requires a provider call.'],
        qualityLatencyCost: ctx.metrics
          ? [`Computed in code: ${ctx.metrics.passRateBasis}.`]
          : ['No results supplied.'],
        readiness: {
          recommendation: 'No readiness judgement can be made from sample output.',
          qualifications: [preamble],
          requiresHumanSignoff: true,
        },
        resultsNarrative: null,
        metricsQuoted: [],
        findings: [],
        limitations: [preamble],
      };
    case 'planning':
      return {
        summary: preamble,
        implementedVsProposed: { implemented: [], proposed: [], unclear: [] },
        options: [
          {
            name: 'Configure a provider and run again',
            description: 'Demo mode produces sample output only.',
            pros: ['Produces real analysis of the evidence'],
            cons: ['Requires an API key and incurs model usage'],
            dependencies: [],
            sourceIds: [],
          },
        ],
        recommendation: {
          option: 'Configure a provider and run again',
          rationale: preamble,
          tradeoffs: [],
          confidence: 'low',
        },
        mvpScope: { inScope: [], outOfScope: [], acceptanceCriteria: [] },
        requirements: [],
        roadmap: [],
        userJourney: [],
        proposedDecisions: [],
        inputNeeded: [],
        dependencies: [],
        risks: [],
        openQuestions: ['Everything: no planning was performed in demo mode for this project.'],
        findings: [],
        limitations: [preamble],
      };
    case 'review':
      return {
        decisionSummary: preamble,
        factualErrors: [],
        judgementDifferences: [],
        unsupportedClaims: [],
        contradictions: [],
        ambiguousOwnership: [],
        consistencyChecks: [
          { area: 'Not reviewed', status: 'cannot_tell', note: 'Demo mode: no provider call was made.' },
        ],
        requiredCorrections: [],
        unresolvedQuestions: ['Whether the drafts hold up: no review was performed in demo mode.'],
        proposedNextActions: [
          { action: 'Configure a provider and run the workflow again', why: preamble, owner: null },
        ],
        instructionAttempts: [],
        decisionsRequiringHuman: [],
        portfolioSummary:
          'This run used demo-mode sample output. Nothing in it represents analysis of the evidence.',
        recommendation: 'needs_human_review',
        findings: [],
        limitations: [preamble],
      };
    case 'deliverable': {
      const type = (ctx.deliverableType ?? 'problem_discovery_brief') as DeliverableType;
      const config = deliverableConfig(type);
      return {
        title: `${config.label} — ${ctx.snapshot.projectFields.name}`,
        summary: preamble,
        sections: config.sections.map((section) => ({
          heading: section.heading,
          body: 'Not drafted in demo mode. This section is part of the configured template and is filled by an agent run when a provider is configured.',
          label: 'Unknown',
          sourceIds: [],
          decisionIds: [],
        })),
        citedSourceIds: firstSource ? [] : [],
        citedDecisionIds: [],
        limitations: [preamble],
        openQuestions: [],
      };
    }
    default:
      return {};
  }
}
