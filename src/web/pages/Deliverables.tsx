import { useMemo, useState } from 'react';
import { useApi, useBusy } from '../hooks';
import { post } from '../api';
import {
  Badge,
  Empty,
  ErrorNote,
  Field,
  Loading,
  OriginBadge,
  Panel,
  ProposedPlanBanner,
  VersionStatusBadge,
  formatDate,
} from '../components';
import { Link } from '../router';
import { useMeta } from '../main';
import { SourcePanel } from '../SourcePanel';
import { diffLines, docToText } from '../diff';
import type { Deliverable, DeliverableType } from '../types';
import type { DeliverableDoc, DeliverableVersion } from '@shared/domain';
import type { DeliverableConfig } from '@shared/deliverables';

export function DeliverablesPage({
  projectId,
  onChanged,
}: {
  projectId: string;
  onChanged: () => void;
}): React.ReactElement {
  const meta = useMeta();
  const { data, error, loading, reload } = useApi<{ deliverables: Deliverable[]; runs: RunSummaryLite[] }>(
    `/projects/${projectId}/deliverables`,
  );
  const busy = useBusy();
  const [notice, setNotice] = useState<string | null>(null);

  const existing = data?.deliverables ?? [];
  const existingTypes = new Set(existing.map((d) => d.type));
  const missing = meta.deliverables.filter((config) => !existingTypes.has(config.type));

  const generate = async (type: DeliverableType): Promise<void> => {
    const result = await busy.run(() => post<{ run: { id: string; status: string } }>(`/projects/${projectId}/deliverables`, { type }));
    if (result) {
      setNotice(
        `Drafted from the evidence alone in run ${result.run.id} (${result.run.status}). No earlier stage drafts informed it, so check it against the evidence before use.`,
      );
      reload();
      onChanged();
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Deliverables</h1>
          <p className="sub">
            Every deliverable is versioned. Agent output is a draft; a user edit saves a new version; only you can
            accept one. Accepted versions are never rewritten — if a dependency changes they are flagged instead.
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            const result = await busy.run(() => post<{ updated: number }>(`/projects/${projectId}/deliverables/refresh`));
            if (result) setNotice(`Dependency check complete: ${result.updated} version(s) changed state.`);
            reload();
            onChanged();
          }}
          disabled={busy.busy}
        >
          Re-check dependencies
        </button>
      </div>

      {notice ? (
        <div className="banner info" role="status">
          {notice}
        </div>
      ) : null}
      {busy.error ? <ErrorNote error={busy.error} /> : null}
      {loading && !data ? <Loading what="deliverables" /> : null}
      {error ? <ErrorNote error={error} onRetry={reload} /> : null}

      {data ? (
        <>
          {existing.length === 0 ? (
            <Empty>
              <p>No deliverables yet.</p>
              <p className="small">
                Run a workflow — each one drafts its deliverables — or draft one directly from the evidence below.
              </p>
            </Empty>
          ) : (
            <Panel title={`Drafted (${existing.length})`}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Deliverable</th>
                    <th scope="col">Latest version</th>
                    <th scope="col">Status</th>
                    <th scope="col">Versions</th>
                    <th scope="col">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {existing.map((deliverable) => {
                    const latest = deliverable.versions[deliverable.versions.length - 1];
                    const run = data.runs.find((r) => r.id === latest?.runId);
                    return (
                      <tr key={deliverable.id}>
                        <td>
                          <Link to={`/projects/${projectId}/deliverables/${deliverable.id}`}>
                            <strong>{deliverable.title}</strong>
                          </Link>
                          {deliverable.validatedTemplate ? null : (
                            <>
                              {' '}
                              <Badge tone="warn">template, not validated</Badge>
                            </>
                          )}
                          {run?.workflow === 'plan_feature' ? (
                            <>
                              {' '}
                              <Badge tone="info">proposed plan</Badge>
                            </>
                          ) : null}
                        </td>
                        <td>v{latest?.version ?? '—'}</td>
                        <td>
                          {latest ? <VersionStatusBadge status={latest.status} /> : null}
                          {latest && latest.staleDependencies.length > 0 ? (
                            <div className="tiny" style={{ color: 'var(--warn)' }}>
                              {latest.staleDependencies.length} dependency change(s)
                            </div>
                          ) : null}
                        </td>
                        <td className="num">{deliverable.versions.length}</td>
                        <td className="small muted nowrap">{formatDate(deliverable.updatedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Panel>
          )}

          <Panel
            title="Draft another"
            description="Drafting here uses the evidence only: no discovery, planning or evaluation stage informs it. Running a workflow produces better-grounded drafts."
          >
            <div className="grid-2">
              {missing.map((config) => (
                <div key={config.type} className="panel flat">
                  <div className="row">
                    <strong>{config.label}</strong>
                    {config.validated ? (
                      <Badge tone="ok">validated</Badge>
                    ) : (
                      <Badge tone="warn">template, not validated</Badge>
                    )}
                  </div>
                  <p className="small muted" style={{ marginTop: '0.3rem' }}>
                    {config.purpose}
                  </p>
                  <button type="button" className="small" disabled={busy.busy} onClick={() => void generate(config.type)}>
                    {busy.busy ? 'Drafting…' : 'Draft from evidence'}
                  </button>
                </div>
              ))}
              {missing.length === 0 ? <p className="muted small">Every deliverable type has been drafted.</p> : null}
            </div>
          </Panel>
        </>
      ) : null}
    </>
  );
}

export interface RunSummaryLite {
  id: string;
  workflow: string;
  mode: string;
  outputOrigin: 'live' | 'recorded_live_run' | 'fixture';
}

interface DetailResponse {
  deliverable: Deliverable;
  runs: RunSummaryLite[];
  config: DeliverableConfig;
  sources: { id: string; title: string; processingStatus: string; synthetic: boolean }[];
  decisions: { id: string; text: string; state: string }[];
}

export function DeliverableDetailPage({
  projectId,
  deliverableId,
  onChanged,
}: {
  projectId: string;
  deliverableId: string;
  onChanged: () => void;
}): React.ReactElement {
  const { data, error, loading, reload } = useApi<DetailResponse>(`/deliverables/${deliverableId}`);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DeliverableDoc | null>(null);
  const [showDiff, setShowDiff] = useState(false);
  const [source, setSource] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const busy = useBusy();

  const deliverable = data?.deliverable;
  const versions = deliverable?.versions ?? [];
  const selected = useMemo(
    () => versions.find((v) => v.id === selectedVersionId) ?? versions[versions.length - 1] ?? null,
    [versions, selectedVersionId],
  );
  const previous = useMemo(() => {
    if (!selected) return null;
    const index = versions.findIndex((v) => v.id === selected.id);
    return index > 0 ? (versions[index - 1] as DeliverableVersion) : null;
  }, [versions, selected]);

  if (loading && !data) return <Loading what="the deliverable" />;
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!data || !deliverable || !selected) return <Loading what="the deliverable" />;

  const doc = editing && draft ? draft : selected.doc;
  const sourceRun = data.runs.find((r) => r.id === selected.runId) ?? null;

  const startEditing = (): void => {
    setDraft(JSON.parse(JSON.stringify(selected.doc)) as DeliverableDoc);
    setEditing(true);
  };

  const saveRevision = async (): Promise<void> => {
    if (!draft) return;
    const result = await busy.run(() => post(`/deliverables/${deliverable.id}/versions`, { doc: draft }));
    if (result !== undefined) {
      setEditing(false);
      setDraft(null);
      setSelectedVersionId(null);
      setNotice('Saved as a new version. Earlier versions are unchanged.');
      reload();
      onChanged();
    }
  };

  const accept = async (): Promise<void> => {
    const result = await busy.run(() => post(`/versions/${selected.id}/accept`));
    if (result !== undefined) {
      setNotice(`Version ${selected.version} accepted. Agents cannot change this; only you can.`);
      reload();
      onChanged();
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{deliverable.title}</h1>
          <p className="sub">{data.config.purpose}</p>
          <div className="row" style={{ marginTop: '0.4rem' }}>
            {deliverable.validatedTemplate ? (
              <Badge tone="ok">validated deliverable type</Badge>
            ) : (
              <Badge tone="warn">template, not validated</Badge>
            )}
            <VersionStatusBadge status={selected.status} />
            <Badge>v{selected.version}</Badge>
            <Badge tone="neutral">{selected.createdBy === 'agent_run' ? 'From an agent run' : 'User edit'}</Badge>
            {sourceRun ? <OriginBadge origin={sourceRun.outputOrigin} /> : null}
          </div>
        </div>
        <div className="row">
          <a className="btn" href={`/api/versions/${selected.id}/export.md`} download>
            Export Markdown
          </a>
          {editing ? (
            <>
              <button type="button" className="primary" onClick={() => void saveRevision()} disabled={busy.busy}>
                {busy.busy ? 'Saving…' : 'Save as new version'}
              </button>
              <button type="button" onClick={() => { setEditing(false); setDraft(null); }}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={startEditing}>
                Edit
              </button>
              {selected.status !== 'accepted' ? (
                <button type="button" className="primary" onClick={() => void accept()} disabled={busy.busy}>
                  Accept this version
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>

      {notice ? (
        <div className="banner ok" role="status">
          {notice}
        </div>
      ) : null}
      {busy.error ? <ErrorNote error={busy.error} /> : null}
      <ProposedPlanBanner workflow={sourceRun?.workflow} mode={sourceRun?.mode} />

      {selected.staleDependencies.length > 0 ? (
        <div className="banner warn">
          <strong>Needs review.</strong> A dependency this version cites has changed since it was saved:
          <ul className="clean small" style={{ marginTop: '0.3rem' }}>
            {selected.staleDependencies.map((dep) => (
              <li key={`${dep.kind}-${dep.id}`}>{dep.detail}</li>
            ))}
          </ul>
          {selected.acceptedAt ? (
            <p className="small" style={{ marginTop: '0.3rem' }}>
              This version was accepted on {formatDate(selected.acceptedAt)}. It has not been changed — edit it and save
              a revision if the change matters.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="grid-2">
        <div>
          <Panel title={editing ? 'Editing (a new version will be saved)' : 'Document'}>
            {editing && draft ? (
              <DocEditor draft={draft} setDraft={setDraft} sources={data.sources} decisions={data.decisions} />
            ) : (
              <div className="doc">
                <h2>{doc.title}</h2>
                <p>{doc.summary}</p>
                {doc.sections.map((section, index) => (
                  <section key={`${index}-${section.heading}`}>
                    <h2>{section.heading}</h2>
                    <div className="section-meta">
                      {section.label ? <Badge>{section.label}</Badge> : null}
                      {(section.sourceIds ?? []).map((id) => (
                        <button key={id} type="button" className="quiet small mono" onClick={() => setSource(id)}>
                          {id}
                        </button>
                      ))}
                    </div>
                    <div className="body">{section.body}</div>
                    {section.note ? <p className="small muted">{section.note}</p> : null}
                  </section>
                ))}
                {doc.limitations.length > 0 ? (
                  <>
                    <h2>Limitations</h2>
                    <ul className="clean">
                      {doc.limitations.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {doc.openQuestions.length > 0 ? (
                  <>
                    <h2>Open questions</h2>
                    <ul className="clean">
                      {doc.openQuestions.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </div>
            )}
          </Panel>

          {previous && !editing ? (
            <Panel
              title={`Changes from v${previous.version} to v${selected.version}`}
              actions={
                <button type="button" className="small" onClick={() => setShowDiff((v) => !v)}>
                  {showDiff ? 'Hide diff' : 'Show diff'}
                </button>
              }
            >
              {showDiff ? (
                <pre className="source-text">
                  {diffLines(docToText(previous.doc), docToText(selected.doc)).map((line, index) =>
                    line.kind === 'same' ? (
                      <span key={index}>{line.text}{'\n'}</span>
                    ) : (
                      <span key={index} className={line.kind === 'added' ? 'diff-add' : 'diff-del'}>
                        {line.kind === 'added' ? '+ ' : '- '}
                        {line.text}
                      </span>
                    ),
                  )}
                </pre>
              ) : (
                <p className="small muted">Compare this version with the one before it.</p>
              )}
            </Panel>
          ) : null}
        </div>

        <div>
          <Panel title={`Versions (${versions.length})`}>
            <ul className="none col" style={{ gap: '0.35rem' }}>
              {[...versions].reverse().map((version) => (
                <li key={version.id}>
                  <button
                    type="button"
                    className={version.id === selected.id ? 'primary small' : 'small'}
                    style={{ width: '100%', justifyContent: 'flex-start' }}
                    onClick={() => {
                      setSelectedVersionId(version.id);
                      setEditing(false);
                    }}
                  >
                    v{version.version} · {version.createdBy === 'agent_run' ? 'agent' : 'you'} ·{' '}
                    {formatDate(version.createdAt)}
                  </button>
                  <div className="row tiny" style={{ gap: '0.3rem', marginTop: '0.15rem' }}>
                    <VersionStatusBadge status={version.status} />
                    {version.staleDependencies.length > 0 ? <Badge tone="warn">dependency changed</Badge> : null}
                  </div>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="References">
            <h4>Evidence cited</h4>
            {selected.citedSourceIds.length === 0 ? (
              <p className="small muted">No evidence cited by this version.</p>
            ) : (
              <ul className="clean small">
                {selected.citedSourceIds.map((id) => {
                  const match = data.sources.find((s) => s.id === id);
                  return (
                    <li key={id}>
                      <button type="button" className="quiet small" onClick={() => setSource(id)}>
                        {match?.title ?? id}
                      </button>{' '}
                      <span className="mono tiny muted">{id}</span>
                      {match ? null : <Badge tone="danger">removed</Badge>}
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="divider" />
            <h4>Decisions cited</h4>
            {selected.citedDecisionIds.length === 0 ? (
              <p className="small muted">No decision cited by this version.</p>
            ) : (
              <ul className="clean small">
                {selected.citedDecisionIds.map((id) => {
                  const match = data.decisions.find((d) => d.id === id);
                  return (
                    <li key={id}>
                      {match?.text ?? id} <Badge>{match?.state ?? 'unknown'}</Badge>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="divider" />
            <dl className="kv">
              <dt>Snapshot</dt>
              <dd className="mono tiny">{selected.snapshotId ?? '—'}</dd>
              <dt>Run</dt>
              <dd>
                {selected.runId ? (
                  <Link to={`/projects/${projectId}/runs/${selected.runId}`} className="mono tiny">
                    {selected.runId}
                  </Link>
                ) : (
                  <span className="muted">user edit</span>
                )}
              </dd>
              <dt>Created</dt>
              <dd>{formatDate(selected.createdAt)}</dd>
              {selected.acceptedAt ? (
                <>
                  <dt>Accepted</dt>
                  <dd>{formatDate(selected.acceptedAt)}</dd>
                </>
              ) : null}
            </dl>
          </Panel>

          <Panel title="Section schema" description="The sections this deliverable type is configured to produce.">
            <ol className="clean small">
              {data.config.sections.map((section) => (
                <li key={section.heading}>
                  <strong>{section.heading}</strong> — <span className="muted">{section.guidance}</span>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>

      {source ? <SourcePanel sourceId={source} onClose={() => setSource(null)} /> : null}
    </>
  );
}

function DocEditor({
  draft,
  setDraft,
  sources,
  decisions,
}: {
  draft: DeliverableDoc;
  setDraft: (doc: DeliverableDoc) => void;
  sources: { id: string; title: string }[];
  decisions: { id: string; text: string }[];
}): React.ReactElement {
  const update = (patch: Partial<DeliverableDoc>): void => setDraft({ ...draft, ...patch });

  return (
    <div className="col">
      <Field label="Title">
        <input type="text" value={draft.title} onChange={(e) => update({ title: e.target.value })} />
      </Field>
      <Field label="Summary">
        <textarea value={draft.summary} onChange={(e) => update({ summary: e.target.value })} />
      </Field>

      {draft.sections.map((section, index) => (
        <fieldset key={index}>
          <legend>Section {index + 1}</legend>
          <div className="col">
            <Field label="Heading">
              <input
                type="text"
                value={section.heading}
                onChange={(e) => {
                  const sections = [...draft.sections];
                  sections[index] = { ...section, heading: e.target.value };
                  update({ sections });
                }}
              />
            </Field>
            <Field label="Body">
              <textarea
                className="code"
                value={section.body}
                onChange={(e) => {
                  const sections = [...draft.sections];
                  sections[index] = { ...section, body: e.target.value };
                  update({ sections });
                }}
              />
            </Field>
            <button
              type="button"
              className="danger small"
              onClick={() => update({ sections: draft.sections.filter((_, i) => i !== index) })}
            >
              Remove section
            </button>
          </div>
        </fieldset>
      ))}
      <button
        type="button"
        className="small"
        onClick={() => update({ sections: [...draft.sections, { heading: 'New section', body: '' }] })}
      >
        Add section
      </button>

      <Field label="Limitations" help="One per line.">
        <textarea
          value={draft.limitations.join('\n')}
          onChange={(e) => update({ limitations: e.target.value.split('\n').filter((l) => l.trim() !== '') })}
        />
      </Field>
      <Field label="Open questions" help="One per line.">
        <textarea
          value={draft.openQuestions.join('\n')}
          onChange={(e) => update({ openQuestions: e.target.value.split('\n').filter((l) => l.trim() !== '') })}
        />
      </Field>

      <fieldset>
        <legend>Evidence cited by this version</legend>
        <p className="tiny muted">
          These are recorded as the version's dependencies. If one of them changes later, this version is marked needs
          review.
        </p>
        <div className="col" style={{ gap: '0.2rem' }}>
          {sources.map((source) => (
            <label key={source.id} className="row small" style={{ gap: '0.4rem' }}>
              <input
                type="checkbox"
                checked={draft.citedSourceIds.includes(source.id)}
                onChange={(e) =>
                  update({
                    citedSourceIds: e.target.checked
                      ? [...draft.citedSourceIds, source.id]
                      : draft.citedSourceIds.filter((id) => id !== source.id),
                  })
                }
              />
              <span>
                {source.title} <span className="mono tiny muted">{source.id}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {decisions.length > 0 ? (
        <fieldset>
          <legend>Decisions cited by this version</legend>
          <div className="col" style={{ gap: '0.2rem' }}>
            {decisions.map((decision) => (
              <label key={decision.id} className="row small" style={{ gap: '0.4rem' }}>
                <input
                  type="checkbox"
                  checked={draft.citedDecisionIds.includes(decision.id)}
                  onChange={(e) =>
                    update({
                      citedDecisionIds: e.target.checked
                        ? [...draft.citedDecisionIds, decision.id]
                        : draft.citedDecisionIds.filter((id) => id !== decision.id),
                    })
                  }
                />
                <span>{decision.text}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
    </div>
  );
}
