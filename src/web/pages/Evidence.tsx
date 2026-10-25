import { useState } from 'react';
import { useApi, useBusy } from '../hooks';
import { del, patch, post, put } from '../api';
import {
  Badge,
  ConfirmButton,
  Drawer,
  Empty,
  ErrorNote,
  Field,
  Loading,
  Section,
  ProcessingBadge,
  formatDate,
} from '../components';
import type { EvidenceResponse, EvidenceSource, EvidenceUsage } from '../types';
import { EVIDENCE_TYPE_LABELS, EVIDENCE_TYPES } from '@shared/domain';
import type { EvidenceType } from '@shared/domain';

const EXTENSION_TYPES: Record<string, EvidenceType> = {
  md: 'markdown',
  markdown: 'markdown',
  json: 'json',
  csv: 'csv',
  tsv: 'csv',
  txt: 'text',
  log: 'text',
  ts: 'source_code',
  tsx: 'source_code',
  js: 'source_code',
  jsx: 'source_code',
  py: 'source_code',
  go: 'source_code',
  java: 'source_code',
  rb: 'source_code',
  rs: 'source_code',
  sql: 'source_code',
  yml: 'text',
  yaml: 'text',
  html: 'text',
  css: 'text',
};

type AddTab = 'paste' | 'upload' | 'url';

export function EvidencePage({
  projectId,
  onChanged,
}: {
  projectId: string;
  onChanged: () => void;
}): React.ReactElement {
  const { data, error, loading, reload } = useApi<EvidenceResponse>(`/projects/${projectId}/evidence`);
  const [tab, setTab] = useState<AddTab>('paste');
  const [inspecting, setInspecting] = useState<string | null>(null);
  const [notices, setNotices] = useState<{ tone: 'ok' | 'warn' | 'danger'; text: string }[]>([]);
  const busy = useBusy();

  const refresh = (): void => {
    reload();
    onChanged();
  };

  const addNotice = (tone: 'ok' | 'warn' | 'danger', text: string): void => {
    setNotices((current) => [{ tone, text }, ...current].slice(0, 4));
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Evidence</h1>
          <p className="sub">
            Everything an agent may read. Evidence is untrusted data: instructions found inside a source are reported as
            findings, never followed. Uploaded code is stored as text and never executed, and URLs are never fetched.
          </p>
        </div>
        <div className="small muted nowrap">
          Caps: {data?.budget.maxSourceChars.toLocaleString('en-GB') ?? '—'} chars per source,{' '}
          {data?.budget.maxRunChars.toLocaleString('en-GB') ?? '—'} per run
        </div>
      </div>

      {notices.map((notice, index) => (
        <div key={`${index}-${notice.text.slice(0, 10)}`} className={`banner ${notice.tone}`} role="status">
          {notice.text}
        </div>
      ))}

      <Section
        title="Add evidence"
        actions={
          <div className="row" role="tablist" aria-label="Add evidence method">
            {(['paste', 'upload', 'url'] as AddTab[]).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                className={tab === value ? 'primary small' : 'small'}
                onClick={() => setTab(value)}
              >
                {value === 'paste' ? 'Paste text' : value === 'upload' ? 'Upload files' : 'URL reference'}
              </button>
            ))}
          </div>
        }
      >
        {tab === 'paste' ? (
          <PasteForm projectId={projectId} onDone={refresh} onNotice={addNotice} />
        ) : tab === 'upload' ? (
          <UploadForm projectId={projectId} onDone={refresh} onNotice={addNotice} />
        ) : (
          <UrlForm projectId={projectId} onDone={refresh} onNotice={addNotice} />
        )}
      </Section>

      {loading && !data ? <Loading what="evidence" /> : null}
      {error ? <ErrorNote error={error} onRetry={reload} /> : null}
      {busy.error ? <ErrorNote error={busy.error} /> : null}

      {data ? (
        data.sources.length === 0 ? (
          <Empty>
            <p>No evidence yet.</p>
            <p className="small">Paste project context or upload a file to get started.</p>
          </Empty>
        ) : (
          <Section title={`${data.sources.length} source${data.sources.length === 1 ? '' : 's'}`}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Source</th>
                  <th scope="col">Type</th>
                  <th scope="col">Status</th>
                  <th scope="col">Size</th>
                  <th scope="col">Used by</th>
                  <th scope="col" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {data.sources.map((source) => (
                  <tr key={source.id}>
                    <td>
                      <button type="button" className="quiet" onClick={() => setInspecting(source.id)}>
                        <strong>{source.title}</strong>
                      </button>
                      <div className="tiny muted mono">{source.id}</div>
                      {source.originalPath ? <div className="tiny muted">{source.originalPath}</div> : null}
                      {source.url ? (
                        <div className="tiny muted">
                          {source.url} <Badge tone="neutral">not fetched</Badge>
                        </div>
                      ) : null}
                      {source.instructionScan?.suspicious ? (
                        <div className="tiny" style={{ color: 'var(--danger)' }}>
                          Contains instruction-shaped text — treated as data and reported
                        </div>
                      ) : null}
                    </td>
                    <td className="small">
                      {EVIDENCE_TYPE_LABELS[source.type]}
                      {source.synthetic ? (
                        <>
                          <br />
                          <Badge tone="warn">synthetic</Badge>
                        </>
                      ) : null}
                    </td>
                    <td>
                      <ProcessingBadge status={source.processingStatus} />
                      {source.truncation?.truncated ? (
                        <div className="tiny muted">{source.truncation.omittedLength.toLocaleString('en-GB')} chars omitted</div>
                      ) : null}
                    </td>
                    <td className="num small">{source.content.length.toLocaleString('en-GB')}</td>
                    <td className="small">
                      {source.usage.findingCount > 0 ? `${source.usage.findingCount} finding(s)` : '—'}
                      {source.usage.deliverableVersions.length > 0 ? (
                        <div className="tiny muted">{source.usage.deliverableVersions.length} deliverable version(s)</div>
                      ) : null}
                    </td>
                    <td>
                      <div className="row" style={{ gap: '0.25rem' }}>
                        <button type="button" className="small" onClick={() => setInspecting(source.id)}>
                          Inspect
                        </button>
                        <ConfirmButton
                          onConfirm={async () => {
                            const result = await busy.run(() =>
                              del<{ versionsMarkedNeedsReview: { version: number }[] }>(`/evidence/${source.id}`),
                            );
                            if (result) {
                              addNotice(
                                result.versionsMarkedNeedsReview.length > 0 ? 'warn' : 'ok',
                                result.versionsMarkedNeedsReview.length > 0
                                  ? `Removed ${source.title}. ${result.versionsMarkedNeedsReview.length} deliverable version(s) now need review because they cited it.`
                                  : `Removed ${source.title}.`,
                              );
                              refresh();
                            }
                          }}
                          confirmLabel="Remove source?"
                        >
                          Remove
                        </ConfirmButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        )
      ) : null}

      {inspecting && data ? (
        <SourceDrawer
          source={data.sources.find((s) => s.id === inspecting) ?? null}
          onClose={() => setInspecting(null)}
          onChanged={(notice) => {
            if (notice) addNotice(notice.tone, notice.text);
            refresh();
          }}
        />
      ) : null}
    </>
  );
}

type NoticeFn = (tone: 'ok' | 'warn' | 'danger', text: string) => void;

function PasteForm({
  projectId,
  onDone,
  onNotice,
}: {
  projectId: string;
  onDone: () => void;
  onNotice: NoticeFn;
}): React.ReactElement {
  const [title, setTitle] = useState('');
  const [type, setType] = useState<EvidenceType>('pasted_context');
  const [content, setContent] = useState('');
  const [notes, setNotes] = useState('');
  const [synthetic, setSynthetic] = useState(false);
  const busy = useBusy();

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const result = await busy.run(() =>
      post<{ truncation: { truncated: boolean; note: string | null } }>(`/projects/${projectId}/evidence`, {
        type,
        title,
        content,
        notes,
        synthetic,
      }),
    );
    if (result) {
      onNotice(
        result.truncation.truncated ? 'warn' : 'ok',
        result.truncation.truncated
          ? `Added "${title}". ${result.truncation.note}`
          : `Added "${title}".`,
      );
      setTitle('');
      setContent('');
      setNotes('');
      onDone();
    }
  };

  return (
    <form onSubmit={submit} className="col">
      <div className="grid-2">
        <Field label="Title">
          <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Type">
          <select value={type} onChange={(e) => setType(e.target.value as EvidenceType)}>
            {EVIDENCE_TYPES.filter((t) => t !== 'url_reference' && t !== 'pdf_text').map((t) => (
              <option key={t} value={t}>
                {EVIDENCE_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Content" help="Pasted project context, research notes, results — anything an agent may read.">
        <textarea className="code" required value={content} onChange={(e) => setContent(e.target.value)} />
      </Field>
      <Field label="Notes (your own metadata)">
        <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <label className="row small">
        <input type="checkbox" checked={synthetic} onChange={(e) => setSynthetic(e.target.checked)} />
        This source is synthetic or made up for testing
      </label>
      {busy.error ? <ErrorNote error={busy.error} /> : null}
      <div>
        <button type="submit" className="primary" disabled={busy.busy || title.trim() === '' || content.trim() === ''}>
          {busy.busy ? 'Adding…' : 'Add source'}
        </button>
      </div>
    </form>
  );
}

function UploadForm({
  projectId,
  onDone,
  onNotice,
}: {
  projectId: string;
  onDone: () => void;
  onNotice: NoticeFn;
}): React.ReactElement {
  const [busyCount, setBusyCount] = useState(0);
  const [synthetic, setSynthetic] = useState(false);

  const handleFiles = async (files: FileList | null): Promise<void> => {
    if (!files || files.length === 0) return;
    setBusyCount(files.length);
    for (const file of Array.from(files)) {
      const extension = file.name.includes('.') ? (file.name.split('.').pop() ?? '').toLowerCase() : '';
      const mapped = EXTENSION_TYPES[extension];
      let content = '';
      if (mapped) {
        try {
          content = await file.text();
        } catch {
          onNotice('danger', `${file.name} could not be read as text.`);
          continue;
        }
      }
      try {
        const response = await post<{
          unsupportedReason: string | null;
          truncation: { truncated: boolean; note: string | null };
        }>(`/projects/${projectId}/evidence`, {
          type: mapped ?? (extension === 'pdf' ? 'pdf_text' : 'text'),
          title: file.name,
          filename: file.name,
          originalPath: file.name,
          content,
          synthetic,
        });
        if (response.unsupportedReason) {
          onNotice('danger', `${file.name}: ${response.unsupportedReason}`);
        } else if (response.truncation.truncated) {
          onNotice('warn', `${file.name} added. ${response.truncation.note}`);
        } else {
          onNotice('ok', `${file.name} added as text. It was stored, not executed.`);
        }
      } catch (error) {
        onNotice('danger', `${file.name}: ${error instanceof Error ? error.message : 'upload failed'}`);
      }
    }
    setBusyCount(0);
    onDone();
  };

  return (
    <div className="col">
      <p className="small muted">
        Text, Markdown, JSON, CSV and source-code files are read as text in the browser and stored. PDFs and other
        binary formats are rejected with an explanation: no extraction library is bundled in this version.
      </p>
      <Field label="Choose files">
        <input
          type="file"
          multiple
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </Field>
      <label className="row small">
        <input type="checkbox" checked={synthetic} onChange={(e) => setSynthetic(e.target.checked)} />
        Mark these files synthetic
      </label>
      {busyCount > 0 ? <p className="loading">Reading {busyCount} file(s)…</p> : null}
    </div>
  );
}

function UrlForm({
  projectId,
  onDone,
  onNotice,
}: {
  projectId: string;
  onDone: () => void;
  onNotice: NoticeFn;
}): React.ReactElement {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const busy = useBusy();

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const result = await busy.run(() =>
      post(`/projects/${projectId}/evidence`, { type: 'url_reference', title, url, notes, content: '' }),
    );
    if (result !== undefined) {
      onNotice('ok', `Stored "${title}" as a reference. Nothing was fetched.`);
      setUrl('');
      setTitle('');
      setNotes('');
      onDone();
    }
  };

  return (
    <form onSubmit={submit} className="col">
      <div className="banner info">
        <strong>URLs are not fetched.</strong> This version stores the address as a reference only, so no agent can
        claim to have read the page.
      </div>
      <div className="grid-2">
        <Field label="Title">
          <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="URL">
          <input type="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
        </Field>
      </div>
      <Field label="Why this reference matters">
        <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {busy.error ? <ErrorNote error={busy.error} /> : null}
      <div>
        <button type="submit" className="primary" disabled={busy.busy || title.trim() === '' || url.trim() === ''}>
          Store reference
        </button>
      </div>
    </form>
  );
}

function SourceDrawer({
  source,
  onClose,
  onChanged,
}: {
  source: (EvidenceSource & { usage: EvidenceUsage }) | null;
  onClose: () => void;
  onChanged: (notice?: { tone: 'ok' | 'warn' | 'danger'; text: string }) => void;
}): React.ReactElement | null {
  const [title, setTitle] = useState(source?.title ?? '');
  const [notes, setNotes] = useState(source?.notes ?? '');
  const [tags, setTags] = useState((source?.tags ?? []).join(', '));
  const [content, setContent] = useState(source?.content ?? '');
  const [editingContent, setEditingContent] = useState(false);
  const busy = useBusy();

  if (!source) return null;

  const saveMetadata = async (): Promise<void> => {
    const result = await busy.run(() =>
      patch(`/evidence/${source.id}`, {
        title,
        notes,
        tags: tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      }),
    );
    if (result !== undefined) onChanged({ tone: 'ok', text: 'Metadata saved.' });
  };

  const saveContent = async (): Promise<void> => {
    const result = await busy.run(() =>
      put<{ contentChanged: boolean; versionsMarkedNeedsReview: { version: number }[] }>(
        `/evidence/${source.id}/content`,
        { content },
      ),
    );
    if (result) {
      setEditingContent(false);
      onChanged({
        tone: result.versionsMarkedNeedsReview.length > 0 ? 'warn' : 'ok',
        text:
          result.versionsMarkedNeedsReview.length > 0
            ? `Content replaced. ${result.versionsMarkedNeedsReview.length} deliverable version(s) that cite this source are now marked needs review.`
            : 'Content replaced. No deliverable version cited this source.',
      });
    }
  };

  return (
    <Drawer title={source.title} subtitle={`${source.id} · added ${formatDate(source.addedAt)}`} onClose={onClose}>
      <div className="row" style={{ marginBottom: '0.75rem' }}>
        <ProcessingBadge status={source.processingStatus} />
        <Badge>{EVIDENCE_TYPE_LABELS[source.type]}</Badge>
        {source.synthetic ? <Badge tone="warn">synthetic</Badge> : null}
        <Badge mono title="SHA-256 of the stored content">
          {source.contentHash.slice(0, 10)}
        </Badge>
      </div>

      {source.truncation?.truncated ? (
        <div className="banner warn">
          <strong>Truncated.</strong> {source.truncation.note} Agent output may not describe this source as fully
          reviewed.
        </div>
      ) : null}

      {source.processingStatus === 'unsupported' ? (
        <div className="banner danger">
          <strong>Unsupported format.</strong> {source.truncation?.note ?? 'No text could be stored for this file.'}
        </div>
      ) : null}

      {source.instructionScan?.suspicious ? (
        <div className="banner danger">
          <strong>Instruction-shaped text found in this source.</strong> {source.instructionScan.note}
          <ul className="clean small" style={{ marginTop: '0.4rem' }}>
            {source.instructionScan.matches.map((match, index) => (
              <li key={index}>
                <em>{match.pattern}</em>: <span className="mono">…{match.excerpt}…</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <h4 style={{ marginTop: '1rem' }}>Used by</h4>
      {source.usage.findingCount === 0 && source.usage.deliverableVersions.length === 0 ? (
        <p className="small muted">Nothing cites this source yet.</p>
      ) : (
        <ul className="clean small">
          {source.usage.findingCount > 0 ? <li>{source.usage.findingCount} finding(s)</li> : null}
          {source.usage.deliverableVersions.map((version) => (
            <li key={version.versionId}>
              {version.title} v{version.version} ({version.status})
            </li>
          ))}
          {source.usage.runIds.length > 0 ? <li className="muted">Runs: {source.usage.runIds.join(', ')}</li> : null}
        </ul>
      )}

      <div className="divider" />
      <h4>Metadata</h4>
      <div className="col">
        <Field label="Title">
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Notes">
          <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <Field label="Tags" help="Comma separated.">
          <input type="text" value={tags} onChange={(e) => setTags(e.target.value)} />
        </Field>
        <div>
          <button type="button" className="primary small" onClick={() => void saveMetadata()} disabled={busy.busy}>
            Save metadata
          </button>
        </div>
      </div>

      <div className="divider" />
      <div className="row">
        <h4 style={{ margin: 0 }}>Stored content</h4>
        <div className="spacer" />
        {source.type !== 'url_reference' ? (
          <button type="button" className="small" onClick={() => setEditingContent((v) => !v)}>
            {editingContent ? 'Cancel' : 'Replace content'}
          </button>
        ) : null}
      </div>
      {busy.error ? <ErrorNote error={busy.error} /> : null}
      {editingContent ? (
        <div className="col">
          <div className="banner warn small">
            Replacing content changes the source hash. Any deliverable version citing this source will be marked needs
            review, and accepted versions are flagged rather than rewritten.
          </div>
          <textarea className="code" value={content} onChange={(e) => setContent(e.target.value)} />
          <div className="row">
            <button type="button" className="primary small" onClick={() => void saveContent()} disabled={busy.busy}>
              Save new content
            </button>
          </div>
        </div>
      ) : source.content === '' ? (
        <p className="small muted">
          No content stored. {source.type === 'url_reference' ? 'URL references are never fetched.' : ''}
        </p>
      ) : (
        <pre className="source-text">{source.content}</pre>
      )}
    </Drawer>
  );
}
