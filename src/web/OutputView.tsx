import { useState } from 'react';
import { Badge, ClaimLabelBadge } from './components';
import { isClaimLabel } from '@shared/claims';

/**
 * Renders a validated stage output without bespoke code per schema: keys become headings,
 * strings become text, object arrays become cards. The raw JSON stays one click away so
 * nothing is hidden from inspection.
 */
export function OutputView({ value, onOpenSource }: { value: unknown; onOpenSource?: (id: string) => void }): React.ReactElement {
  const [raw, setRaw] = useState(false);
  if (value === null || value === undefined) return <p className="muted small">No output recorded.</p>;
  return (
    <div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="quiet small" onClick={() => setRaw((v) => !v)}>
          {raw ? 'Show readable view' : 'Show raw JSON'}
        </button>
      </div>
      {raw ? (
        <pre className="source-text">{JSON.stringify(value, null, 2)}</pre>
      ) : (
        <Node value={value} depth={0} onOpenSource={onOpenSource} />
      )}
    </div>
  );
}

function humanise(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/gu, '$1 $2').replace(/_/gu, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function Node({
  value,
  depth,
  onOpenSource,
}: {
  value: unknown;
  depth: number;
  onOpenSource?: (id: string) => void;
}): React.ReactElement {
  if (value === null || value === undefined || value === '') return <span className="muted small">—</span>;
  if (typeof value === 'string') {
    if (isClaimLabel(value)) return <ClaimLabelBadge label={value} />;
    return <span className="pre-wrap">{value}</span>;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return <span>{String(value)}</span>;

  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="muted small">none</span>;
    if (value.every((item) => typeof item === 'string')) {
      return (
        <ul className="clean small">
          {(value as string[]).map((item, index) => (
            <li key={`${index}-${item.slice(0, 10)}`}>
              {onOpenSource && /^src_[a-z0-9_]+$/iu.test(item) ? (
                <button type="button" className="quiet small mono" onClick={() => onOpenSource(item)}>
                  {item}
                </button>
              ) : (
                item
              )}
            </li>
          ))}
        </ul>
      );
    }
    return (
      <ul className="none col" style={{ gap: '0.5rem' }}>
        {value.map((item, index) => (
          <li key={index} className="panel flat" style={{ padding: '0.6rem 0.75rem' }}>
            <Node value={item} depth={depth + 1} onOpenSource={onOpenSource} />
          </li>
        ))}
      </ul>
    );
  }

  const entries = Object.entries(value as Record<string, unknown>);
  return (
    <dl className="kv" style={{ margin: 0 }}>
      {entries.map(([key, child]) => (
        <ChildRow key={key} name={key} child={child} depth={depth} onOpenSource={onOpenSource} />
      ))}
    </dl>
  );
}

function ChildRow({
  name,
  child,
  depth,
  onOpenSource,
}: {
  name: string;
  child: unknown;
  depth: number;
  onOpenSource?: (id: string) => void;
}): React.ReactElement {
  const isSourceList = (name === 'sourceIds' || name === 'caseIds') && Array.isArray(child);
  return (
    <>
      <dt>{humanise(name)}</dt>
      <dd>
        {isSourceList ? (
          (child as string[]).length === 0 ? (
            <span className="muted small">none</span>
          ) : (
            <span className="row" style={{ gap: '0.25rem' }}>
              {(child as string[]).map((id) =>
                onOpenSource && name === 'sourceIds' ? (
                  <button key={id} type="button" className="quiet small mono" onClick={() => onOpenSource(id)}>
                    {id}
                  </button>
                ) : (
                  <Badge key={id} mono>
                    {id}
                  </Badge>
                ),
              )}
            </span>
          )
        ) : (
          <Node value={child} depth={depth + 1} onOpenSource={onOpenSource} />
        )}
      </dd>
    </>
  );
}
