import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  ClaimLabel,
  DeliverableVersionStatus,
  OutputOrigin,
  ProcessingStatus,
  RunStatus,
  StageStatus,
} from '@shared/domain';
import { CLAIM_LABEL_DEFINITIONS } from '@shared/claims';

export function Panel(props: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  flat?: boolean;
  id?: string;
}): React.ReactElement {
  return (
    <section className={props.flat ? 'panel flat' : 'panel'} {...(props.id ? { id: props.id } : {})}>
      {(props.title || props.actions) && (
        <header>
          <div>
            {typeof props.title === 'string' ? <h2>{props.title}</h2> : props.title}
            {props.description ? <p>{props.description}</p> : null}
          </div>
          {props.actions ? <div className="row">{props.actions}</div> : null}
        </header>
      )}
      {props.children}
    </section>
  );
}

export function Section(props: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  id?: string;
}): React.ReactElement {
  return (
    <section className="section" {...(props.id ? { id: props.id } : {})}>
      <header>
        <div>
          {props.eyebrow ? <h4 style={{ marginBottom: 'var(--s1)' }}>{props.eyebrow}</h4> : null}
          {typeof props.title === 'string' ? <h2>{props.title}</h2> : props.title}
          {props.description ? <p>{props.description}</p> : null}
        </div>
        {props.actions ? <div className="row">{props.actions}</div> : null}
      </header>
      {props.children}
    </section>
  );
}

/**
 * A status, set as a glyph and a word. Colour is never the only carrier, so this survives
 * greyscale and colour-blindness — and it keeps chips for the one taxonomy that needs them.
 */
export function StateText({
  tone = 'neutral',
  children,
  title,
}: {
  tone?: 'ok' | 'alert' | 'attention' | 'quiet' | 'neutral';
  children: ReactNode;
  title?: string;
}): React.ReactElement {
  const cls = tone === 'neutral' ? 'state' : `state is-${tone}`;
  return (
    <span className={cls} {...(title ? { title } : {})}>
      {children}
    </span>
  );
}

export function Stat(props: { value: ReactNode; label: ReactNode; tone?: 'ok' | 'warn' | 'danger' }): React.ReactElement {
  return (
    <div className="stat">
      <div className="value" style={props.tone ? { color: `var(--${props.tone})` } : undefined}>
        {props.value}
      </div>
      <div className="label">{props.label}</div>
    </div>
  );
}

export function Badge(props: {
  children: ReactNode;
  tone?: 'neutral' | 'ok' | 'warn' | 'danger' | 'info';
  mono?: boolean;
  title?: string;
}): React.ReactElement {
  const classes = ['badge', props.tone ?? 'neutral'];
  if (props.mono) classes.push('mono');
  return (
    <span className={classes.join(' ')} {...(props.title ? { title: props.title } : {})}>
      {props.children}
    </span>
  );
}

const LABEL_TONES: Record<ClaimLabel, 'ok' | 'info' | 'warn' | 'neutral' | 'danger'> = {
  Observed: 'ok',
  Reported: 'info',
  Inferred: 'warn',
  Proposed: 'neutral',
  Unknown: 'danger',
};

export function ClaimLabelBadge({ label }: { label: ClaimLabel }): React.ReactElement {
  return (
    <Badge tone={LABEL_TONES[label]} title={CLAIM_LABEL_DEFINITIONS[label].definition}>
      {label}
    </Badge>
  );
}

const ORIGIN_SHORT: Record<OutputOrigin, string> = {
  live: 'Live provider call',
  recorded_live_run: 'Recorded live run',
  fixture: 'Fixture',
};

const ORIGIN_STATE_TONES: Record<OutputOrigin, 'ok' | 'neutral' | 'attention'> = {
  live: 'ok',
  recorded_live_run: 'neutral',
  fixture: 'attention',
};

export function OriginBadge({ origin, title }: { origin: OutputOrigin | null; title?: string }): React.ReactElement {
  if (!origin) return <StateText tone="quiet">Origin not recorded</StateText>;
  return (
    <StateText tone={ORIGIN_STATE_TONES[origin]} {...(title ? { title } : {})}>
      {ORIGIN_SHORT[origin]}
    </StateText>
  );
}

const RUN_STATE_TONES: Record<RunStatus, 'ok' | 'alert' | 'attention' | 'quiet' | 'neutral'> = {
  queued: 'quiet',
  running: 'attention',
  completed: 'ok',
  failed: 'alert',
  cancelled: 'quiet',
  interrupted: 'attention',
};

export function RunStatusBadge({ status }: { status: RunStatus }): React.ReactElement {
  return <StateText tone={RUN_STATE_TONES[status]}>{status}</StateText>;
}

const STAGE_STATE_TONES: Record<StageStatus, 'ok' | 'alert' | 'attention' | 'quiet' | 'neutral'> = {
  queued: 'quiet',
  running: 'attention',
  completed: 'ok',
  failed: 'alert',
  cancelled: 'quiet',
  skipped: 'quiet',
};

export function StageStatusBadge({ status }: { status: StageStatus }): React.ReactElement {
  return <StateText tone={STAGE_STATE_TONES[status]}>{status}</StateText>;
}

const VERSION_LABELS: Record<DeliverableVersionStatus, string> = {
  draft: 'Draft',
  needs_review: 'Needs review',
  accepted: 'Accepted',
};

const VERSION_STATE_TONES: Record<DeliverableVersionStatus, 'ok' | 'attention' | 'quiet'> = {
  draft: 'quiet',
  needs_review: 'attention',
  accepted: 'ok',
};

export function VersionStatusBadge({ status }: { status: DeliverableVersionStatus }): React.ReactElement {
  return <StateText tone={VERSION_STATE_TONES[status]}>{VERSION_LABELS[status]}</StateText>;
}

const PROCESSING_LABELS: Record<ProcessingStatus, string> = {
  processed: 'Processed',
  truncated: 'Truncated',
  unfetched: 'Not fetched',
  unsupported: 'Unsupported format',
};

const PROCESSING_STATE_TONES: Record<ProcessingStatus, 'ok' | 'attention' | 'quiet' | 'alert'> = {
  processed: 'ok',
  truncated: 'attention',
  unfetched: 'quiet',
  unsupported: 'alert',
};

export function ProcessingBadge({ status }: { status: ProcessingStatus }): React.ReactElement {
  return <StateText tone={PROCESSING_STATE_TONES[status]}>{PROCESSING_LABELS[status]}</StateText>;
}

/**
 * This application says "nothing here yet" a great deal, and on purpose — no evidence, no
 * score, no accepted decision. An empty state states the fact and what would change it.
 */
export function Empty({
  title,
  children,
  action,
}: {
  title?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
}): React.ReactElement {
  return (
    <div className="empty">
      {title ? <strong>{title}</strong> : null}
      <div className="small">{children}</div>
      {action ? <div className="row" style={{ justifyContent: 'center', marginTop: 'var(--s3)' }}>{action}</div> : null}
    </div>
  );
}

export function Loading({ what }: { what: string }): React.ReactElement {
  return (
    <p className="loading" role="status">
      Loading {what}…
    </p>
  );
}

export function ErrorNote({ error, onRetry }: { error: string; onRetry?: () => void }): React.ReactElement {
  return (
    <div className="banner danger" role="alert">
      <strong>Something went wrong.</strong> {error}
      {onRetry ? (
        <>
          {' '}
          <button className="small" onClick={onRetry} type="button">
            Try again
          </button>
        </>
      ) : null}
    </div>
  );
}

export function Field(props: {
  label: ReactNode;
  help?: ReactNode;
  children: ReactNode;
}): React.ReactElement {
  return (
    <label className="field">
      <span>{props.label}</span>
      {props.help ? <span className="help">{props.help}</span> : null}
      {props.children}
    </label>
  );
}

export function Drawer(props: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}): React.ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  // onClose is an inline arrow in every caller, so it changes identity on each render.
  // Keeping it in a ref lets the mount effect run exactly once: depending on `props`
  // re-ran it on every render and re-focused the dialog, which swallowed every keystroke
  // after the first in the fields inside the drawer.
  const onCloseRef = useRef(props.onClose);
  useEffect(() => {
    onCloseRef.current = props.onClose;
  });
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="drawer-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <div className="drawer" role="dialog" aria-modal="true" aria-label={typeof props.title === 'string' ? props.title : 'Details'} tabIndex={-1} ref={ref}>
        <header>
          <div>
            <h2>{props.title}</h2>
            {props.subtitle ? <p className="small muted">{props.subtitle}</p> : null}
          </div>
          <button type="button" className="quiet" onClick={props.onClose} aria-label="Close panel">
            Close ✕
          </button>
        </header>
        <div className="body">{props.children}</div>
      </div>
    </div>
  );
}

/** Two-step confirmation so destructive buttons cannot fire by accident. */
export function ConfirmButton(props: {
  onConfirm: () => void;
  children: ReactNode;
  confirmLabel?: string;
  className?: string;
  disabled?: boolean;
}): React.ReactElement {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(id);
  }, [armed]);
  return (
    <button
      type="button"
      className={props.className ?? 'danger small'}
      disabled={props.disabled}
      onClick={() => {
        if (armed) {
          props.onConfirm();
          setArmed(false);
        } else {
          setArmed(true);
        }
      }}
    >
      {armed ? (props.confirmLabel ?? 'Click again to confirm') : props.children}
    </button>
  );
}

export function List({ items, empty }: { items: string[]; empty?: string }): React.ReactElement {
  if (items.length === 0) return <p className="muted small">{empty ?? 'None recorded.'}</p>;
  return (
    <ul className="clean">
      {items.map((item, index) => (
        <li key={`${index}-${item.slice(0, 12)}`}>{item}</li>
      ))}
    </ul>
  );
}

export function SourceChips({
  ids,
  onOpen,
}: {
  ids: string[];
  onOpen?: (id: string) => void;
}): React.ReactElement {
  if (ids.length === 0) return <span className="muted tiny">no source cited</span>;
  return (
    <span className="row" style={{ gap: '0.25rem' }}>
      {ids.map((id) =>
        onOpen ? (
          <button key={id} type="button" className="quiet small mono" onClick={() => onOpen(id)} title="Open this source">
            {id}
          </button>
        ) : (
          <Badge key={id} mono>
            {id}
          </Badge>
        ),
      )}
    </span>
  );
}

export function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
}

export function duration(from: string | null, to: string | null): string {
  if (!from || !to) return '—';
  const ms = new Date(to).getTime() - new Date(from).getTime();
  if (!Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

/**
 * Workflow B produces a plan, not a description of what exists. Everything it touches is
 * labelled as proposed, in the run, in the deliverables it drafts and in the export.
 */
export function ProposedPlanBanner({ workflow, mode }: { workflow?: string; mode?: string }): React.ReactElement | null {
  const isPlan = workflow === 'plan_feature' || mode === 'plan_from_the_start';
  if (!isPlan) return null;
  return (
    <div className="banner info" role="note">
      <strong>Proposed plan.</strong> Nothing here describes behaviour that exists today unless it is labelled Observed
      or Reported and cites a source. No effort estimate, date or outcome is claimed.
    </div>
  );
}
