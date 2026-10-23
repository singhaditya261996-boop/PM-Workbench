import { useApi } from './hooks';
import { Badge, Drawer, ErrorNote, Loading, ProcessingBadge, formatDate } from './components';
import type { EvidenceSource, EvidenceUsage } from './types';
import { EVIDENCE_TYPE_LABELS } from '@shared/domain';
import { locateExcerpt, verifyExcerpt } from '@shared/text';

/**
 * Opens an evidence source beside a finding, with the quoted excerpt highlighted where it
 * can be located. A quotation that cannot be found is said so plainly.
 */
export function SourcePanel({
  sourceId,
  excerpt,
  onClose,
}: {
  sourceId: string;
  excerpt?: string | null;
  onClose: () => void;
}): React.ReactElement {
  const { data, error, loading, reload } = useApi<{ source: EvidenceSource; usage: EvidenceUsage }>(
    `/evidence/${sourceId}`,
  );

  return (
    <Drawer
      title={data?.source.title ?? sourceId}
      subtitle={data ? `${data.source.id} · added ${formatDate(data.source.addedAt)}` : sourceId}
      onClose={onClose}
    >
      {loading && !data ? <Loading what="the source" /> : null}
      {error ? <ErrorNote error={error} onRetry={reload} /> : null}
      {data ? <SourceBody source={data.source} usage={data.usage} excerpt={excerpt ?? null} /> : null}
    </Drawer>
  );
}

function SourceBody({
  source,
  usage,
  excerpt,
}: {
  source: EvidenceSource;
  usage: EvidenceUsage;
  excerpt: string | null;
}): React.ReactElement {
  const verification = excerpt ? verifyExcerpt(excerpt, source.content) : null;
  const located = excerpt && verification?.result === 'verified' ? locateExcerpt(excerpt, source.content) : null;

  return (
    <>
      <div className="row" style={{ marginBottom: '0.75rem' }}>
        <ProcessingBadge status={source.processingStatus} />
        <Badge>{EVIDENCE_TYPE_LABELS[source.type]}</Badge>
        {source.synthetic ? <Badge tone="warn">synthetic</Badge> : null}
        <Badge mono title="SHA-256 of the stored content">
          {source.contentHash.slice(0, 10)}
        </Badge>
      </div>

      {source.originalPath ? (
        <p className="small muted">
          Original path: <span className="mono">{source.originalPath}</span>
          {source.type === 'source_code' ? ' — stored and read as text, never executed.' : ''}
        </p>
      ) : null}
      {source.url ? (
        <p className="small muted">
          {source.url} — <strong>not fetched.</strong> This version never retrieves a URL.
        </p>
      ) : null}

      {source.truncation?.truncated ? (
        <div className="banner warn">
          <strong>Truncated.</strong> {source.truncation.note}
        </div>
      ) : null}

      {source.instructionScan?.suspicious ? (
        <div className="banner danger">
          <strong>This source contains instruction-shaped text.</strong> {source.instructionScan.note}
        </div>
      ) : null}

      {excerpt ? (
        <>
          <h4 style={{ marginTop: '1rem' }}>Quoted excerpt</h4>
          <blockquote className="excerpt">{excerpt}</blockquote>
          {verification?.result === 'verified' ? (
            <p className="small" style={{ color: 'var(--ok)' }}>
              Verified: this text appears in the source{verification.reason ? ` (${verification.reason})` : ''}.
              {located ? ' It is highlighted below.' : ''}
            </p>
          ) : (
            <p className="small" style={{ color: 'var(--danger)' }}>
              Not verified: {verification?.reason ?? 'this text was not found in the source.'} The finding that quotes
              it is marked “citation not verified”.
            </p>
          )}
        </>
      ) : null}

      <h4 style={{ marginTop: '1rem' }}>Stored content</h4>
      {source.content === '' ? (
        <p className="small muted">No content stored for this source.</p>
      ) : located ? (
        <pre className="source-text">
          {source.content.slice(0, located.start)}
          <mark>{source.content.slice(located.start, located.end)}</mark>
          {source.content.slice(located.end)}
        </pre>
      ) : (
        <pre className="source-text">{source.content}</pre>
      )}

      <h4 style={{ marginTop: '1rem' }}>Used by</h4>
      {usage.findingCount === 0 && usage.deliverableVersions.length === 0 ? (
        <p className="small muted">Nothing cites this source yet.</p>
      ) : (
        <ul className="clean small">
          {usage.findingCount > 0 ? <li>{usage.findingCount} finding(s)</li> : null}
          {usage.deliverableVersions.map((version) => (
            <li key={version.versionId}>
              {version.title} v{version.version} ({version.status})
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
