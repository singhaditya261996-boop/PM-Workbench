import type { Db } from './db';
import { getProject, listAssumptions } from './repos/projects';
import { listEvidence } from './repos/evidence';
import { listDecisions } from './repos/decisions';
import { listDeliverables } from './repos/deliverables';
import { effectiveCheckResults, listFindingsByProject, listRuns } from './repos/runs';
import type {
  Assumption,
  CheckResult,
  Decision,
  EvidenceSource,
  Finding,
  Project,
  Run,
} from '../shared/domain';

export interface OverviewAwaitingItem {
  kind: 'decision' | 'deliverable_version' | 'required_correction';
  id: string;
  label: string;
  detail: string;
  /** What the row leads with, and the supporting line under it. Differs by kind: a
   * decision leads with the decision itself, a stale version with which version it is. */
  primary: string;
  secondary: string | null;
  href: string;
}

export interface Overview {
  project: Project;
  evidence: {
    total: number;
    byType: { type: string; count: number }[];
    truncated: number;
    unfetched: number;
    unsupported: number;
    synthetic: number;
    instructionFlagged: number;
  };
  acceptedDirection: Decision[];
  openAssumptions: Assumption[];
  openQuestions: Assumption[];
  latestRun: Run | null;
  latestRunChecks: CheckResult[];
  awaiting: OverviewAwaitingItem[];
  recommendedNextAction: { action: string; why: string; href: string };
  counts: {
    findings: number;
    verifiedFindings: number;
    unverifiedCitations: number;
    flaggedClaims: number;
    deliverables: number;
    acceptedVersions: number;
    needsReviewVersions: number;
    runs: number;
  };
  recentFindings: Finding[];
}

export function buildOverview(db: Db, projectId: string): Overview | null {
  const project = getProject(db, projectId);
  if (!project) return null;

  const evidence = listEvidence(db, projectId);
  const decisions = listDecisions(db, projectId);
  const assumptions = listAssumptions(db, projectId);
  const deliverables = listDeliverables(db, projectId);
  const runs = listRuns(db, projectId);
  const findings = listFindingsByProject(db, projectId);
  const latestRun = runs[0] ?? null;
  const latestRunChecks = latestRun ? effectiveCheckResults(db, latestRun.id) : [];

  const byType = new Map<string, number>();
  for (const source of evidence) byType.set(source.type, (byType.get(source.type) ?? 0) + 1);

  const awaiting: OverviewAwaitingItem[] = [];
  for (const decision of decisions.filter((d) => d.state === 'proposed')) {
    awaiting.push({
      kind: 'decision',
      id: decision.id,
      label: 'Decision awaiting your review',
      detail: decision.text,
      primary: decision.text,
      secondary: null,
      href: `#/projects/${projectId}/decisions`,
    });
  }
  for (const deliverable of deliverables) {
    for (const version of deliverable.versions) {
      if (version.status === 'needs_review') {
        const why =
          version.staleDependencies.length > 0
            ? version.staleDependencies.map((d) => d.detail).join(' ')
            : 'Marked as needing review.';
        awaiting.push({
          kind: 'deliverable_version',
          id: version.id,
          label: `${deliverable.title} v${version.version} needs review`,
          detail: why,
          primary: `${deliverable.title} v${version.version}`,
          secondary: why,
          href: `#/projects/${projectId}/deliverables/${deliverable.id}`,
        });
      }
    }
  }
  for (const check of latestRunChecks.filter((c) => c.status === 'fail')) {
    for (const issue of check.issues.filter((i) => i.severity === 'error')) {
      awaiting.push({
        kind: 'required_correction',
        id: `${latestRun?.id ?? 'run'}-${check.name}-${awaiting.length}`,
        label: `Check failed: ${check.name.replace(/_/gu, ' ')}`,
        detail: issue.message,
        primary: issue.message,
        secondary: `Failed check: ${check.name.replace(/_/gu, ' ')}`,
        href: `#/projects/${projectId}/runs/${latestRun?.id ?? ''}`,
      });
    }
  }

  const needsReviewVersions = deliverables.flatMap((d) => d.versions.filter((v) => v.status === 'needs_review'));
  const acceptedVersions = deliverables.flatMap((d) => d.versions.filter((v) => v.status === 'accepted'));

  return {
    project,
    evidence: summariseEvidence(evidence, byType),
    acceptedDirection: decisions.filter((d) => d.state === 'accepted'),
    openAssumptions: assumptions.filter((a) => a.kind === 'assumption' && (a.status === 'open' || a.status === 'testing')),
    openQuestions: assumptions.filter((a) => a.kind === 'open_question' && a.status === 'open'),
    latestRun,
    latestRunChecks,
    awaiting,
    recommendedNextAction: recommendNextAction({
      projectId,
      evidenceCount: evidence.length,
      runs,
      proposedDecisions: decisions.filter((d) => d.state === 'proposed').length,
      needsReview: needsReviewVersions.length,
      failedChecks: latestRunChecks.filter((c) => c.status === 'fail').length,
      highAssumptions: assumptions.filter((a) => a.kind === 'assumption' && a.status === 'open' && a.priority === 'high').length,
    }),
    counts: {
      findings: findings.length,
      verifiedFindings: findings.filter((f) => f.excerptVerification === 'verified').length,
      unverifiedCitations: findings.filter((f) => f.excerptVerification === 'not_verified').length,
      flaggedClaims: findings.filter((f) => f.flags.length > 0).length,
      deliverables: deliverables.length,
      acceptedVersions: acceptedVersions.length,
      needsReviewVersions: needsReviewVersions.length,
      runs: runs.length,
    },
    recentFindings: findings.slice(0, 5),
  };
}

function summariseEvidence(evidence: EvidenceSource[], byType: Map<string, number>): Overview['evidence'] {
  return {
    total: evidence.length,
    byType: [...byType.entries()].map(([type, count]) => ({ type, count })),
    truncated: evidence.filter((s) => s.processingStatus === 'truncated').length,
    unfetched: evidence.filter((s) => s.processingStatus === 'unfetched').length,
    unsupported: evidence.filter((s) => s.processingStatus === 'unsupported').length,
    synthetic: evidence.filter((s) => s.synthetic).length,
    instructionFlagged: evidence.filter((s) => s.instructionScan?.suspicious).length,
  };
}

function recommendNextAction(input: {
  projectId: string;
  evidenceCount: number;
  runs: Run[];
  proposedDecisions: number;
  needsReview: number;
  failedChecks: number;
  highAssumptions: number;
}): Overview['recommendedNextAction'] {
  const base = `#/projects/${input.projectId}`;
  if (input.evidenceCount === 0) {
    return {
      action: 'Add evidence',
      why: 'No evidence has been added yet, so no agent output could be supported by a source.',
      href: `${base}/evidence`,
    };
  }
  const interrupted = input.runs.find((r) => r.status === 'interrupted' || r.status === 'failed');
  if (interrupted) {
    return {
      action: 'Retry the unfinished run',
      why: `Run ${interrupted.id} ended as ${interrupted.status}. Retry it from the failed stage before relying on its output.`,
      href: `${base}/runs/${interrupted.id}`,
    };
  }
  if (input.runs.length === 0) {
    return {
      action: 'Run Workflow A — Audit current project',
      why: 'Evidence is in place but nothing has been analysed yet.',
      href: `${base}/workflows`,
    };
  }
  if (input.failedChecks > 0) {
    return {
      action: 'Resolve the failed deterministic checks',
      why: `${input.failedChecks} check(s) failed on the most recent run. Unverified citations must be corrected before the output is used.`,
      href: `${base}/runs/${input.runs[0]?.id ?? ''}`,
    };
  }
  if (input.proposedDecisions > 0) {
    return {
      action: `Review ${input.proposedDecisions} proposed decision(s)`,
      why: 'Agents can only propose. Nothing becomes an accepted decision until you accept it.',
      href: `${base}/decisions`,
    };
  }
  if (input.needsReview > 0) {
    return {
      action: `Re-check ${input.needsReview} deliverable version(s) marked needs review`,
      why: 'A dependency these versions cite has changed since they were saved.',
      href: `${base}/deliverables`,
    };
  }
  if (input.highAssumptions > 0) {
    return {
      action: 'Plan validation for the highest-priority assumptions',
      why: `${input.highAssumptions} high-priority assumption(s) are still untested.`,
      href: `${base}/workflows`,
    };
  }
  return {
    action: 'Run Workflow C — Evaluate AI quality',
    why: 'The record is current. Evaluation coverage is the usual next gap once planning is settled.',
    href: `${base}/workflows`,
  };
}
