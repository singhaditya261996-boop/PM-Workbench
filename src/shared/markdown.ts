import type {
  Decision,
  Deliverable,
  DeliverableVersion,
  EvidenceSource,
  OutputOrigin,
  Project,
} from './domain';
import type { RunMode, WorkflowId } from './domain';
import { OUTPUT_ORIGIN_LABELS } from './domain';
import { deliverableConfig } from './deliverables';

export interface ExportContext {
  project: Pick<Project, 'name' | 'stage' | 'synthetic'>;
  deliverable: Pick<Deliverable, 'type' | 'title' | 'validatedTemplate'>;
  version: DeliverableVersion;
  origin: OutputOrigin | null;
  /** Set when the version came from an agent run, so the export can label a plan as proposed. */
  workflow?: WorkflowId | null;
  mode?: RunMode | null;
  sources: Pick<EvidenceSource, 'id' | 'title' | 'processingStatus' | 'synthetic'>[];
  decisions: Pick<Decision, 'id' | 'text' | 'state'>[];
}

const STATUS_LABELS = {
  draft: 'Draft',
  needs_review: 'Needs review',
  accepted: 'Accepted',
} as const;

export function deliverableToMarkdown(ctx: ExportContext): string {
  const { version, deliverable, project } = ctx;
  const config = deliverableConfig(deliverable.type);
  const lines: string[] = [];

  lines.push(`# ${version.doc.title || deliverable.title}`);
  lines.push('');
  if (project.synthetic) {
    lines.push('> **Synthetic demo project.** Every item in this document comes from seeded synthetic evidence.');
    lines.push('');
  }
  if (ctx.workflow === 'plan_feature' || ctx.mode === 'plan_from_the_start') {
    lines.push(
      '> **Proposed plan.** Nothing in this document describes behaviour that exists today unless it is labelled Observed or Reported and cites a source. No effort estimate, date or outcome is claimed.',
    );
    lines.push('');
  }
  if (!deliverable.validatedTemplate) {
    lines.push('> **Template, not validated.** This deliverable type ships as a configured template; its prompt and schema have not been validated to the same depth as the core six.');
    lines.push('');
  }
  lines.push('| Field | Value |');
  lines.push('| --- | --- |');
  lines.push(`| Project | ${project.name} (stage: ${project.stage}) |`);
  lines.push(`| Deliverable | ${config.label} |`);
  lines.push(`| Version | v${version.version} |`);
  lines.push(`| Status | ${STATUS_LABELS[version.status]} |`);
  lines.push(`| Created by | ${version.createdBy === 'agent_run' ? 'Agent run' : 'User edit'} |`);
  lines.push(`| Output origin | ${ctx.origin ? OUTPUT_ORIGIN_LABELS[ctx.origin] : 'Not applicable (user edit)'} |`);
  lines.push(`| Run | ${version.runId ?? '—'} |`);
  lines.push(`| Snapshot | ${version.snapshotId ?? '—'} |`);
  lines.push(`| Created | ${version.createdAt} |`);
  if (version.acceptedAt) lines.push(`| Accepted | ${version.acceptedAt} |`);
  lines.push('');

  if (version.staleDependencies.length > 0) {
    lines.push('## Needs review');
    lines.push('');
    lines.push('A dependency this version relies on has changed since it was saved:');
    lines.push('');
    for (const dep of version.staleDependencies) {
      lines.push(`- ${dep.detail}`);
    }
    lines.push('');
  }

  lines.push('## Summary');
  lines.push('');
  lines.push(version.doc.summary);
  lines.push('');

  for (const section of version.doc.sections) {
    lines.push(`## ${section.heading}`);
    lines.push('');
    if (section.label) lines.push(`*Claim label: ${section.label}*`);
    if (section.sourceIds && section.sourceIds.length > 0) {
      lines.push(`*Sources: ${section.sourceIds.join(', ')}*`);
    }
    if (section.decisionIds && section.decisionIds.length > 0) {
      lines.push(`*Decisions: ${section.decisionIds.join(', ')}*`);
    }
    if (section.label || section.sourceIds?.length || section.decisionIds?.length) lines.push('');
    lines.push(section.body.trim());
    if (section.note) {
      lines.push('');
      lines.push(`> ${section.note}`);
    }
    lines.push('');
  }

  if (version.doc.limitations.length > 0) {
    lines.push('## Limitations');
    lines.push('');
    for (const item of version.doc.limitations) lines.push(`- ${item}`);
    lines.push('');
  }

  if (version.doc.openQuestions.length > 0) {
    lines.push('## Open questions');
    lines.push('');
    for (const item of version.doc.openQuestions) lines.push(`- ${item}`);
    lines.push('');
  }

  lines.push('## References');
  lines.push('');
  if (ctx.sources.length === 0) {
    lines.push('No evidence sources were cited by this version.');
  } else {
    lines.push('Evidence sources cited:');
    lines.push('');
    for (const source of ctx.sources) {
      const flags = [source.processingStatus === 'truncated' ? 'truncated' : null, source.synthetic ? 'synthetic' : null]
        .filter(Boolean)
        .join(', ');
      lines.push(`- \`${source.id}\` — ${source.title}${flags ? ` (${flags})` : ''}`);
    }
  }
  lines.push('');
  if (ctx.decisions.length > 0) {
    lines.push('Decisions cited:');
    lines.push('');
    for (const decision of ctx.decisions) {
      lines.push(`- \`${decision.id}\` — ${decision.text} (${decision.state})`);
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('');
  lines.push(
    'Produced with PM Workbench. Agent output is a draft until a human accepts a version; agents cannot change decision or acceptance states. Nothing in this document was fetched from the internet.',
  );
  lines.push('');

  return lines.join('\n');
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 60) || 'deliverable';
}
