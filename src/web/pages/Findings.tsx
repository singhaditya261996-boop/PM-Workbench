import { useMemo, useState } from 'react';
import { useApi } from '../hooks';
import { Badge, ClaimLabelBadge, Empty, ErrorNote, Loading, Panel, SourceChips, formatDate } from '../components';
import { SourcePanel } from '../SourcePanel';
import type { Finding } from '../types';
import { CLAIM_LABELS } from '@shared/claims';
import { FINDING_FLAG_LABELS } from '@shared/domain';
import type { ClaimLabel, FindingFlag } from '@shared/domain';

const VERIFICATION_LABELS: Record<Finding['excerptVerification'], string> = {
  verified: 'Excerpt verified',
  not_verified: 'Citation not verified',
  unverifiable: 'Quoted beyond the admitted text',
  no_excerpt: 'No excerpt quoted',
};

const VERIFICATION_TONES: Record<Finding['excerptVerification'], 'ok' | 'danger' | 'warn' | 'neutral'> = {
  verified: 'ok',
  not_verified: 'danger',
  unverifiable: 'warn',
  no_excerpt: 'neutral',
};

export function FindingsPage({ projectId }: { projectId: string }): React.ReactElement {
  const { data, error, loading, reload } = useApi<{ findings: Finding[] }>(`/projects/${projectId}/findings`);
  const [label, setLabel] = useState<ClaimLabel | 'all'>('all');
  const [flag, setFlag] = useState<FindingFlag | 'all'>('all');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<{
    sourceId: string;
    excerpt: string | null;
    verification?: { result: Finding['excerptVerification']; note: string | null };
  } | null>(null);

  const findings = data?.findings ?? [];
  const filtered = useMemo(
    () =>
      findings.filter((finding) => {
        if (label !== 'all' && finding.label !== label) return false;
        if (flag !== 'all' && !finding.flags.includes(flag)) return false;
        if (search.trim() !== '' && !finding.claim.toLowerCase().includes(search.trim().toLowerCase())) return false;
        return true;
      }),
    [findings, label, flag, search],
  );

  const counts = useMemo(
    () => ({
      verified: findings.filter((f) => f.excerptVerification === 'verified').length,
      unverified: findings.filter((f) => f.excerptVerification === 'not_verified').length,
      flagged: findings.filter((f) => f.flags.length > 0).length,
    }),
    [findings],
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Findings</h1>
          <p className="sub">
            Every claim an agent made, with its label, its source and the result of the excerpt check that ran in code.
            Click a source id to open it with the quotation highlighted.
          </p>
        </div>
        <div className="row small">
          <Badge tone="ok">{counts.verified} verified excerpts</Badge>
          <Badge tone={counts.unverified > 0 ? 'danger' : 'neutral'}>{counts.unverified} unverified</Badge>
          <Badge tone={counts.flagged > 0 ? 'warn' : 'neutral'}>{counts.flagged} flagged</Badge>
        </div>
      </div>

      {loading && !data ? <Loading what="findings" /> : null}
      {error ? <ErrorNote error={error} onRetry={reload} /> : null}

      {data ? (
        findings.length === 0 ? (
          <Empty>
            <p>No findings yet.</p>
            <p className="small">Run a workflow and its agents will record claims here, each with a label and a source.</p>
          </Empty>
        ) : (
          <Panel
            title={`${filtered.length} of ${findings.length} findings`}
            actions={
              <div className="row">
                <label className="row small" style={{ gap: '0.3rem' }}>
                  <span className="muted">Label</span>
                  <select value={label} onChange={(e) => setLabel(e.target.value as ClaimLabel | 'all')}>
                    <option value="all">All</option>
                    {CLAIM_LABELS.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="row small" style={{ gap: '0.3rem' }}>
                  <span className="muted">Flag</span>
                  <select value={flag} onChange={(e) => setFlag(e.target.value as FindingFlag | 'all')}>
                    <option value="all">All</option>
                    {(Object.keys(FINDING_FLAG_LABELS) as FindingFlag[]).map((value) => (
                      <option key={value} value={value}>
                        {FINDING_FLAG_LABELS[value]}
                      </option>
                    ))}
                  </select>
                </label>
                <input
                  type="search"
                  value={search}
                  placeholder="Search claims"
                  aria-label="Search claims"
                  onChange={(e) => setSearch(e.target.value)}
                  style={{ width: '12rem' }}
                />
              </div>
            }
          >
            {filtered.length === 0 ? (
              <p className="muted small">No finding matches these filters.</p>
            ) : (
              <ul className="none col" style={{ gap: '0.75rem' }}>
                {filtered.map((finding) => (
                  <li key={finding.id} className="panel flat">
                    <div className="row">
                      <ClaimLabelBadge label={finding.label} />
                      <Badge tone={VERIFICATION_TONES[finding.excerptVerification]}>
                        {VERIFICATION_LABELS[finding.excerptVerification]}
                      </Badge>
                      {finding.flags.map((f) => (
                        <Badge key={f} tone={f === 'model_assessment' ? 'info' : 'warn'}>
                          {FINDING_FLAG_LABELS[f]}
                        </Badge>
                      ))}
                      <div className="spacer" />
                      <span className="tiny muted nowrap">
                        {finding.stageKey} · {formatDate(finding.createdAt)}
                      </span>
                    </div>

                    <p style={{ marginTop: '0.5rem', marginBottom: '0.4rem' }}>
                      <strong>{finding.claim}</strong>
                    </p>

                    {finding.excerpt ? (
                      <blockquote className="excerpt">{finding.excerpt}</blockquote>
                    ) : null}
                    {finding.excerptVerification === 'not_verified' && finding.excerptVerificationNote ? (
                      <p className="small" style={{ color: 'var(--danger)' }}>
                        {finding.excerptVerificationNote} — this claim must be corrected or dropped.
                      </p>
                    ) : null}
                    {finding.excerptVerification === 'unverifiable' && finding.excerptVerificationNote ? (
                      <p className="small" style={{ color: 'var(--warn)' }}>
                        {finding.excerptVerificationNote} — neither confirmed nor contradicted. Re-run with a larger
                        context budget to check it.
                      </p>
                    ) : null}
                    {finding.reasoning ? (
                      <p className="small">
                        <span className="muted">Reasoning: </span>
                        {finding.reasoning}
                      </p>
                    ) : null}
                    {finding.limitations ? (
                      <p className="small">
                        <span className="muted">Limitations: </span>
                        {finding.limitations}
                      </p>
                    ) : null}
                    {finding.recommendation ? (
                      <p className="small">
                        <span className="muted">Recommendation: </span>
                        {finding.recommendation}
                      </p>
                    ) : null}
                    <div className="row small" style={{ marginTop: '0.4rem' }}>
                      <span className="muted">Sources:</span>
                      <SourceChips
                        ids={finding.sourceIds}
                        onOpen={(id) =>
                          setOpen({
                            sourceId: id,
                            excerpt: finding.excerpt,
                            verification: {
                              result: finding.excerptVerification,
                              note: finding.excerptVerificationNote,
                            },
                          })
                        }
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )
      ) : null}

      {open ? (
        <SourcePanel
          sourceId={open.sourceId}
          excerpt={open.excerpt}
          {...(open.verification ? { verification: open.verification } : {})}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}
