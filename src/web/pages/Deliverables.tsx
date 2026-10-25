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
  Section,
  StateText,
  VersionStatusBadge,
  formatDate,
} from '../components';
import { Link, navigate } from '../router';
import { useMeta } from '../main';
import { SourcePanel } from '../SourcePanel';
import { diffLines, docToText } from '../diff';
import type { Deliverable, DeliverableType } from '../types';
import type { DeliverableDoc, DeliverableVersion } from '@shared/domain';
import type { DeliverableConfig } from '@shared/deliverables';

export interface RunSummaryLite {
  id: string;
  workflow: string;
  mode: string;
  outputOrigin: 'live' | 'recorded_live_run' | 'fixture';
}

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
  const stale = existing.filter((d) => d.versions.some((v) => v.staleDependencies.length > 0)).length;

  const generate = async (type: DeliverableType): Promise<void> => {
    const result = await busy.run(() =>
      post<{ run: { id: string } }>(`/projects/${projectId}/deliverables`, { type }),
    );
    if (result) {
      onChanged();
      navigate(`/projects/${projectId}/runs/${result.run.id}`);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Deliverables</h1>
          <p className="sub">
            Every deliverable is versioned. Agent output is a draft, your edit saves a new version, and only you can
            accept one. An accepted version is flagged when its evidence changes — never rewritten.
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            const result = await busy.run(() =>
              post<{ updated: number }>(`/projects/${projectId}/deliverables/refresh`),
            );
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
        <div className="banner info" role="status" style={{ marginBottom: 'var(--s5)' }}>
          {notice}
        </div>
      ) : null}
      {busy.error ? <ErrorNote error={busy.error} /> : null}
      {loading && !data ? <Loading what="deliverables" /> : null}
      {error ? <ErrorNote error={error} onRetry={reload} /> : null}

      {data ? (
        <>
          {existing.length === 0 ? (
            <Empty title="No deliverables yet">
              Each workflow drafts its own deliverables. You can also draft one straight from the evidence below,
              though a workflow produces better-grounded drafts.
              <div style={{ marginTop: 'var(--s3)' }}>
                <Link to={`/projects/${projectId}/workflows`} className="btn">
                  Set up a run
                </Link>
              </div>
            </Empty>
          ) : (
            <Section
              title={`Drafted (${existing.length})`}
              description={
                stale > 0
                  ? `${stale} of them cite evidence that has changed since the version was saved.`
                  : 'Every version is current with the evidence it cites.'
              }
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">Deliverable</th>
                    <th scope="col">Latest</th>
                    <th scope="col">State</th>
                    <th scope="col" className="num">
                      Versions
                    </th>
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
                          <Link to={`/projects/${projectId}/deliverables/${deliverable.id}`}>{deliverable.title}</Link>
                          <div className="entry-meta" style={{ marginTop: 'var(--s1)', marginBottom: 0 }}>
                            {deliverable.validatedTemplate ? null : <span>template, not validated</span>}
                            {run?.workflow === 'plan_feature' ? <span>proposed plan</span> : null}
                            {run ? <OriginBadge origin={run.outputOrigin} /> : null}
                          </div>
                        </td>
                        <td className="mono">v{latest?.version ?? '—'}</td>
                        <td>
                          {latest ? <VersionStatusBadge status={latest.status} /> : null}
                          {latest && latest.staleDependencies.length > 0 ? (
                            <div className="tiny muted">{latest.staleDependencies.length} dependency change(s)</div>
                          ) : null}
                        </td>
                        <td className="num">{deliverable.versions.length}</td>
                        <td className="small muted nowrap">{formatDate(deliverable.updatedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Section>
          )}

          {missing.length > 0 ? (
            <Section
              title="Draft another"
              description="Drafting here uses the evidence only: no discovery, planning or evaluation stage informs it. The run opens so you can follow it."
            >
              <table>
                <tbody>
                  {missing.map((config) => (
                    <tr key={config.type}>
                      <td>
                        <strong>{config.label}</strong>
                        <div className="small muted" style={{ maxWidth: 'var(--measure)' }}>
                          {config.purpose}
                        </div>
                      </td>
                      <td style={{ width: '12rem' }}>
                        {config.validated ? (
                          <StateText tone="ok">validated type</StateText>
                        ) : (
                          <StateText tone="attention">template, not validated</StateText>
                        )}
                      </td>
                      <td style={{ width: '10rem' }}>
                        <button
                          type="button"
                          className="small"
                          disabled={busy.busy}
                          onClick={() => void generate(config.type)}
                        >
                          {busy.busy ? 'Starting…' : 'Draft from evidence'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          ) : null}
        </>
      ) : null}
    </>
  );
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
  const isPlan = sourceRun?.workflow === 'plan_feature' || sourceRun?.mode === 'plan_from_the_start';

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
          <h4>{deliverable.validatedTemplate ? 'Deliverable' : 'Template, not validated'}</h4>
          <h1>{deliverable.title}</h1>
          <div className="entry-meta" style={{ marginTop: 'var(--s2)' }}>
            <span className="mono">v{selected.version}</span>
            <VersionStatusBadge status={selected.status} />
            <span>{selected.createdBy === 'agent_run' ? 'from an agent run' : 'your edit'}</span>
            {sourceRun ? <OriginBadge origin={sourceRun.outputOrigin} /> : null}
            {isPlan ? <span>proposed plan</span> : null}
          </div>
          <p className="sub">{data.config.purpose}</p>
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
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setDraft(null);
                }}
              >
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
        <div className="banner ok" role="status" style={{ marginBottom: 'var(--s5)' }}>
          {notice}
        </div>
      ) : null}
      {busy.error ? <ErrorNote error={busy.error} /> : null}
      {isPlan ? (
        <div className="banner info" role="note" style={{ marginBottom: 'var(--s5)' }}>
          <strong>Proposed plan.</strong> Nothing here describes behaviour that exists today unless it is labelled
          Observed or Reported and cites a source.
        </div>
      ) : null}

      {selected.staleDependencies.length > 0 ? (
        <div className="banner warn" style={{ marginBottom: 'var(--s5)' }}>
          <strong>Needs review.</strong> A dependency this version cites has changed since it was saved:
          <ul className="clean small" style={{ marginTop: 'var(--s2)' }}>
            {selected.staleDependencies.map((dep) => (
              <li key={`${dep.kind}-${dep.id}`}>{dep.detail}</li>
            ))}
          </ul>
          {selected.acceptedAt ? (
            <p className="small" style={{ marginTop: 'var(--s2)' }}>
              It was accepted on {formatDate(selected.acceptedAt)}. It has not been changed — edit it and save a
              revision if the change matters.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="doc-layout">
        <div>
          {editing && draft ? (
            <Section title="Editing" description="Saving creates a new version; the one you are editing is kept.">
              <DocEditor draft={draft} setDraft={setDraft} sources={data.sources} decisions={data.decisions} />
            </Section>
          ) : (
            <article className="doc">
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
            </article>
          )}

          {previous && !editing ? (
            <Section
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
                      <span key={index}>
                        {line.text}
                        {'\n'}
                      </span>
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
            </Section>
          ) : null}
        </div>

        <aside className="doc-aside">
          <section>
            <h4>Versions ({versions.length})</h4>
            <ul className="version-list">
              {[...versions].reverse().map((version) => (
                <li key={version.id}>
                  <button
                    type="button"
                    aria-current={version.id === selected.id}
                    onClick={() => {
                      setSelectedVersionId(version.id);
                      setEditing(false);
                    }}
                  >
                    <span>
                      v{version.version}
                      <div className="tiny muted">
                        {version.createdBy === 'agent_run' ? 'agent' : 'you'} · {formatDate(version.createdAt)}
                      </div>
                      <div className="tiny">
                        <VersionStatusBadge status={version.status} />
                      </div>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h4>Evidence cited</h4>
            {selected.citedSourceIds.length === 0 ? (
              <p className="small muted">None cited by this version.</p>
            ) : (
              <ul>
                {selected.citedSourceIds.map((id) => {
                  const match = data.sources.find((s) => s.id === id);
                  return (
                    <li key={id}>
                      <button type="button" className="quiet small" onClick={() => setSource(id)}>
                        {match?.title ?? id}
                      </button>
                      {match ? null : <StateText tone="alert">removed</StateText>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {selected.citedDecisionIds.length > 0 ? (
            <section>
              <h4>Decisions cited</h4>
              <ul>
                {selected.citedDecisionIds.map((id) => {
                  const match = data.decisions.find((d) => d.id === id);
                  return (
                    <li key={id}>
                      {match?.text ?? id}
                      <div className="tiny muted">{match?.state ?? 'unknown'}</div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section>
            <h4>Provenance</h4>
            <dl className="kv">
              <dt>Run</dt>
              <dd>
                {selected.runId ? (
                  <Link to={`/projects/${projectId}/runs/${selected.runId}`} className="mono tiny">
                    {selected.runId}
                  </Link>
                ) : (
                  <span className="muted">your edit</span>
                )}
              </dd>
              <dt>Snapshot</dt>
              <dd className="mono tiny">{selected.snapshotId ?? '—'}</dd>
              <dt>Created</dt>
              <dd>{formatDate(selected.createdAt)}</dd>
              {selected.acceptedAt ? (
                <>
                  <dt>Accepted</dt>
                  <dd>{formatDate(selected.acceptedAt)}</dd>
                </>
              ) : null}
            </dl>
          </section>

          <section>
            <h4>Section schema</h4>
            <ol className="clean tiny">
              {data.config.sections.map((section) => (
                <li key={section.heading}>{section.heading}</li>
              ))}
            </ol>
          </section>
        </aside>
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
            <div>
              <button
                type="button"
                className="danger small"
                onClick={() => update({ sections: draft.sections.filter((_, i) => i !== index) })}
              >
                Remove section
              </button>
            </div>
          </div>
        </fieldset>
      ))}
      <div>
        <button
          type="button"
          className="small"
          onClick={() => update({ sections: [...draft.sections, { heading: 'New section', body: '' }] })}
        >
          Add section
        </button>
      </div>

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
        <legend>Evidence cited</legend>
        <p className="tiny muted">
          Recorded as this version&rsquo;s dependencies. If one changes later, the version is marked needs review.
        </p>
        <div className="col" style={{ gap: 'var(--s1)' }}>
          {sources.map((source) => (
            <label key={source.id} className="row small" style={{ gap: 'var(--s2)' }}>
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
          <legend>Decisions cited</legend>
          <div className="col" style={{ gap: 'var(--s1)' }}>
            {decisions.map((decision) => (
              <label key={decision.id} className="row small" style={{ gap: 'var(--s2)' }}>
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
