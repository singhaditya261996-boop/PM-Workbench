import type { Decision, DeliverableVersion, EvidenceSource, StaleDependency } from './domain';

/**
 * Staleness detection. A version is marked `needs review` when a dependency it cited has
 * changed since the version was saved. Accepted versions are never regenerated or
 * rewritten automatically — they are flagged, with the changed dependency named.
 */
export interface StalenessInput {
  version: Pick<DeliverableVersion, 'citedSourceIds' | 'citedDecisionIds' | 'dependencies'>;
  sources: Pick<EvidenceSource, 'id' | 'title' | 'contentHash'>[];
  decisions: Pick<Decision, 'id' | 'text' | 'state'>[];
  now?: string;
}

export function detectStaleDependencies({ version, sources, decisions, now }: StalenessInput): StaleDependency[] {
  const detectedAt = now ?? new Date().toISOString();
  const sourceById = new Map(sources.map((s) => [s.id, s]));
  const decisionById = new Map(decisions.map((d) => [d.id, d]));
  const out: StaleDependency[] = [];

  for (const cited of version.citedSourceIds) {
    const fingerprint = version.dependencies.sources.find((s) => s.id === cited);
    const current = sourceById.get(cited);
    if (!current) {
      out.push({
        kind: 'source_removed',
        id: cited,
        title: fingerprint?.title ?? cited,
        detail: `Evidence source "${fingerprint?.title ?? cited}" was removed from the project after this version was saved.`,
        detectedAt,
      });
      continue;
    }
    if (fingerprint && fingerprint.contentHash !== current.contentHash) {
      out.push({
        kind: 'source_changed',
        id: cited,
        title: current.title,
        detail: `Evidence source "${current.title}" changed after this version was saved (content hash ${short(fingerprint.contentHash)} → ${short(current.contentHash)}).`,
        detectedAt,
      });
    }
  }

  for (const cited of version.citedDecisionIds) {
    const fingerprint = version.dependencies.decisions.find((d) => d.id === cited);
    const current = decisionById.get(cited);
    if (!current) continue;
    if (fingerprint && fingerprint.state !== current.state) {
      out.push({
        kind: 'decision_state_changed',
        id: cited,
        title: current.text,
        detail: `Cited decision "${clip(current.text)}" moved from ${fingerprint.state} to ${current.state} after this version was saved.`,
        detectedAt,
      });
    }
  }

  return out;
}

function short(hash: string): string {
  return hash.slice(0, 8);
}

function clip(value: string, max = 60): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}
