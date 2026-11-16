import { useMemo, useState } from 'react';
import { useApi } from '../hooks';
import { ClaimLabelBadge, Empty, ErrorNote, Loading, Section, SourceChips, StateText, formatDate } from '../components';
import { SourcePanel } from '../SourcePanel';
import { Link } from '../router';
import type { Finding } from '../types';
import { CLAIM_LABELS } from '@shared/claims';
import { FINDING_FLAG_LABELS } from '@shared/domain';
import type { ClaimLabel, FindingFlag } from '@shared/domain';

const VERIFICATION: Record<
  Finding['excerptVerification'],
  { label: string; tone: 'ok' | 'alert' | 'attention' | 'quiet' }
> = {
  verified: { label: 'Excerpt verified', tone: 'ok' },
  not_verified: { label: 'Citation not verified', tone: 'alert' },
  unverifiable: { label: 'Quoted beyond the admitted text', tone: 'attention' },
  no_excerpt: { label: 'No excerpt quoted', tone: 'quiet' },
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
            Every claim an agent made, with its label, its sources and the result of the excerpt check that ran in
            code. Open a source to read the quotation in place.
          </p>
        </div>
      </div>

      {findings.length > 0 ? (
        <div className="readout">
          <div>
            <div className="figure">{findings.length}</div>
            <div className="caption">Findings</div>
          </div>
          <div>
            <div className="figure">{counts.verified}</div>
            <div className="caption">Verified excerpts</div>
          </div>
          <div>
            <div className={counts.unverified > 0 ? 'figure is-alert' : 'figure'}>{counts.unverified}</div>
            <div className="caption">Citations not verified</div>
          </div>
          <div>
            <div className={counts.flagged > 0 ? 'figure is-attention' : 'figure'}>{counts.flagged}</div>
            <div className="caption">Flagged</div>
          </div>
        </div>
      ) : null}

      {loading && !data ? <Loading what="findings" /> : null}
      {error ? <ErrorNote error={error} onRetry={reload} /> : null}

      {data ? (
        findings.length === 0 ? (
          <Empty title="No findings yet">
            Findings are recorded when a workflow runs. Each one carries a claim label, the sources it rests on and
            the result of the excerpt check.
            <div style={{ marginTop: 'var(--s3)' }}>
              <Link to={`/projects/${projectId}/workflows`} className="btn">
                Set up a run
              </Link>
            </div>
          </Empty>
        ) : (
          <Section
            title={filtered.length === findings.length ? `${findings.length} findings` : `${filtered.length} of ${findings.length} findings`}
          >
            <div className="toolbar">
              <label>
                Label
                <select value={label} onChange={(e) => setLabel(e.target.value as ClaimLabel | 'all')}>
                  <option value="all">All</option>
                  {CLAIM_LABELS.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Flag
                <select value={flag} onChange={(e) => setFlag(e.target.value as FindingFlag | 'all')}>
                  <option value="all">All</option>
                  {(Object.keys(FINDING_FLAG_LABELS) as FindingFlag[]).map((value) => (
                    <option key={value} value={value}>
                      {FINDING_FLAG_LABELS[value]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Search
                <input
                  type="search"
                  value={search}
                  placeholder="in the claim"
                  aria-label="Search claims"
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <div className="spacer" />
              {filtered.length !== findings.length ? (
                <button
                  type="button"
                  className="quiet small"
                  onClick={() => {
                    setLabel('all');
                    setFlag('all');
                    setSearch('');
                  }}
                >
                  Clear filters
                </button>
              ) : null}
            </div>

            {filtered.length === 0 ? (
              <Empty title="Nothing matches those filters">
                Widen the label or flag, or clear the search.
              </Empty>
            ) : (
              <ul className="entries">
                {filtered.map((finding) => {
                  const verification = VERIFICATION[finding.excerptVerification];
                  return (
                    <li key={finding.id}>
                      <div className="entry-meta">
                        <ClaimLabelBadge label={finding.label} />
                        <StateText tone={verification.tone}>{verification.label}</StateText>
                        {finding.flags
                          // The verification state already says these two; a flag repeating it is noise.
                          .filter((f) => f !== 'citation_not_verified' && f !== 'citation_unverifiable')
                          .map((f) => (
                          <StateText key={f} tone={f === 'model_assessment' ? 'quiet' : 'attention'}>
                            {FINDING_FLAG_LABELS[f]}
                          </StateText>
                        ))}
                        <div className="spacer" />
                        <span className="nowrap">
                          {finding.stageKey} · {formatDate(finding.createdAt)}
                        </span>
                      </div>

                      <p className="entry-claim">{finding.claim}</p>

                      {finding.excerpt ? <blockquote className="excerpt">{finding.excerpt}</blockquote> : null}
                      {finding.excerptVerification === 'not_verified' && finding.excerptVerificationNote ? (
                        <p className="entry-note" style={{ color: 'var(--alert)' }}>
                          {finding.excerptVerificationNote} — this claim must be corrected or dropped.
                        </p>
                      ) : null}
                      {finding.excerptVerification === 'unverifiable' && finding.excerptVerificationNote ? (
                        <p className="entry-note" style={{ color: 'var(--attention)' }}>
                          {finding.excerptVerificationNote} — neither confirmed nor contradicted.
                        </p>
                      ) : null}
                      {finding.reasoning ? (
                        <p className="entry-note">
                          <span className="lbl">Reasoning. </span>
                          {finding.reasoning}
                        </p>
                      ) : null}
                      {finding.limitations ? (
                        <p className="entry-note">
                          <span className="lbl">Limitations. </span>
                          {finding.limitations}
                        </p>
                      ) : null}
                      {finding.recommendation ? (
                        <p className="entry-note">
                          <span className="lbl">Recommendation. </span>
                          {finding.recommendation}
                        </p>
                      ) : null}

                      <div className="entry-sources">
                        <span>Sources</span>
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
                  );
                })}
              </ul>
            )}
          </Section>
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
