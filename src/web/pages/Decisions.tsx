import { useState } from 'react';
import { useApi, useBusy } from '../hooks';
import { post } from '../api';
import { Badge, Empty, ErrorNote, Field, Loading, Section, formatDate } from '../components';
import type { Decision, DecisionState } from '@shared/domain';
import { DECISION_STATE_LABELS } from '@shared/domain';

type DecisionWithTransitions = Decision & { allowedTransitions: DecisionState[] };

const STATE_TONES: Record<DecisionState, 'ok' | 'warn' | 'danger' | 'neutral' | 'info'> = {
  proposed: 'warn',
  accepted: 'ok',
  rejected: 'danger',
  deferred: 'neutral',
  revised: 'info',
};

const ACTION_LABELS: Record<DecisionState, string> = {
  accepted: 'Accept',
  rejected: 'Reject',
  deferred: 'Defer',
  revised: 'Revise',
  proposed: 'Return to proposed',
};

export function DecisionsPage({
  projectId,
  onChanged,
}: {
  projectId: string;
  onChanged: () => void;
}): React.ReactElement {
  const { data, error, loading, reload } = useApi<{ decisions: DecisionWithTransitions[] }>(
    `/projects/${projectId}/decisions`,
  );
  const [adding, setAdding] = useState(false);
  const [newText, setNewText] = useState('');
  const [newRationale, setNewRationale] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const busy = useBusy();

  const decisions = data?.decisions ?? [];
  const proposed = decisions.filter((d) => d.state === 'proposed');
  const settled = decisions.filter((d) => d.state !== 'proposed');

  const addDecision = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const created = await busy.run(() =>
      post(`/projects/${projectId}/decisions`, { text: newText, rationale: newRationale }),
    );
    if (created !== undefined) {
      setNewText('');
      setNewRationale('');
      setAdding(false);
      reload();
      onChanged();
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Decisions</h1>
          <p className="sub">
            Agents can only propose. Accepting, rejecting, deferring or revising a decision is yours, every transition
            needs a rationale, and the whole history is kept.
          </p>
        </div>
        <button type="button" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
          {adding ? 'Cancel' : 'Record your own decision'}
        </button>
      </div>

      {notice ? (
        <div className="banner info" role="status">
          {notice}
        </div>
      ) : null}
      {busy.error ? <ErrorNote error={busy.error} /> : null}

      {adding ? (
        <Section title="New decision" description="Recorded as proposed, so it follows the same review path as agent proposals.">
          <form onSubmit={addDecision} className="col">
            <Field label="Decision">
              <textarea value={newText} required onChange={(e) => setNewText(e.target.value)} />
            </Field>
            <Field label="Rationale">
              <textarea value={newRationale} onChange={(e) => setNewRationale(e.target.value)} />
            </Field>
            <div>
              <button type="submit" className="primary" disabled={busy.busy || newText.trim() === ''}>
                Record as proposed
              </button>
            </div>
          </form>
        </Section>
      ) : null}

      {loading && !data ? <Loading what="decisions" /> : null}
      {error ? <ErrorNote error={error} onRetry={reload} /> : null}

      {data ? (
        decisions.length === 0 ? (
          <Empty>
            <p>No decisions yet.</p>
            <p className="small">Run a workflow: the planning agent proposes decisions for you to review.</p>
          </Empty>
        ) : (
          <>
            <Section
              title={`Awaiting your review (${proposed.length})`}
              description="Nothing here is an accepted direction until you accept it."
            >
              {proposed.length === 0 ? (
                <p className="muted small">Nothing is waiting on you.</p>
              ) : (
                <ul className="none col" style={{ gap: '0.75rem' }}>
                  {proposed.map((decision) => (
                    <DecisionCard
                      key={decision.id}
                      decision={decision}
                      onDone={(message) => {
                        setNotice(message);
                        reload();
                        onChanged();
                      }}
                    />
                  ))}
                </ul>
              )}
            </Section>

            <Section title={`Decision log (${settled.length})`}>
              {settled.length === 0 ? (
                <p className="muted small">No decision has been settled yet.</p>
              ) : (
                <ul className="none col" style={{ gap: '0.75rem' }}>
                  {settled.map((decision) => (
                    <DecisionCard
                      key={decision.id}
                      decision={decision}
                      onDone={(message) => {
                        setNotice(message);
                        reload();
                        onChanged();
                      }}
                    />
                  ))}
                </ul>
              )}
            </Section>
          </>
        )
      ) : null}
    </>
  );
}

function DecisionCard({
  decision,
  onDone,
}: {
  decision: DecisionWithTransitions;
  onDone: (message: string) => void;
}): React.ReactElement {
  const [action, setAction] = useState<DecisionState | null>(null);
  const [rationale, setRationale] = useState('');
  const [revisedText, setRevisedText] = useState(decision.text);
  const busy = useBusy();

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!action) return;
    const result = await busy.run(() =>
      post<{ revision: { id: string } | null; versionsMarkedNeedsReview: unknown[] }>(
        `/decisions/${decision.id}/transition`,
        { to: action, rationale, revisedText: action === 'revised' ? revisedText : undefined },
      ),
    );
    if (result) {
      const stale = result.versionsMarkedNeedsReview.length;
      onDone(
        `Decision moved to ${DECISION_STATE_LABELS[action].toLowerCase()}.${
          result.revision ? ' A new proposed version was created, linked to this one.' : ''
        }${stale > 0 ? ` ${stale} deliverable version(s) that cite it are now marked needs review.` : ''}`,
      );
      setAction(null);
      setRationale('');
    }
  };

  return (
    <li className="panel flat">
      <div className="row">
        <Badge tone={STATE_TONES[decision.state]}>{DECISION_STATE_LABELS[decision.state]}</Badge>
        <Badge>v{decision.version}</Badge>
        {decision.parentId ? <span className="tiny muted mono">revises {decision.parentId}</span> : null}
        <div className="spacer" />
        <span className="tiny muted">{formatDate(decision.createdAt)}</span>
      </div>
      <p style={{ marginTop: '0.5rem', marginBottom: '0.3rem' }}>
        <strong>{decision.text}</strong>
      </p>
      {decision.rationale ? <p className="small muted">{decision.rationale}</p> : null}

      <details style={{ marginTop: '0.4rem' }}>
        <summary className="small muted">History ({decision.history.length})</summary>
        <ul className="clean small">
          {decision.history.map((event) => (
            <li key={event.id}>
              <strong>{event.fromState ? `${event.fromState} → ${event.toState}` : `proposed`}</strong> by {event.actor}{' '}
              · {formatDate(event.createdAt)}
              {event.rationale ? <div className="muted">{event.rationale}</div> : null}
            </li>
          ))}
        </ul>
      </details>

      {decision.allowedTransitions.length > 0 ? (
        <div className="row" style={{ marginTop: '0.6rem' }}>
          {decision.allowedTransitions.map((state) => (
            <button
              key={state}
              type="button"
              className={state === 'accepted' ? 'primary small' : 'small'}
              onClick={() => setAction(action === state ? null : state)}
              aria-expanded={action === state}
            >
              {ACTION_LABELS[state]}
            </button>
          ))}
        </div>
      ) : (
        <p className="tiny muted" style={{ marginTop: '0.5rem' }}>
          This decision was superseded by a revision and cannot change further.
        </p>
      )}

      {action ? (
        <form onSubmit={submit} className="col" style={{ marginTop: '0.6rem' }}>
          {action === 'revised' ? (
            <Field label="Revised decision" help="Creates a new proposed version linked to this one. The original is kept.">
              <textarea value={revisedText} onChange={(e) => setRevisedText(e.target.value)} />
            </Field>
          ) : null}
          <Field label={`Rationale for ${ACTION_LABELS[action].toLowerCase()}`} help="Required, and kept in the history.">
            <textarea value={rationale} required onChange={(e) => setRationale(e.target.value)} autoFocus />
          </Field>
          {busy.error ? <ErrorNote error={busy.error} /> : null}
          <div className="row">
            <button type="submit" className="primary small" disabled={busy.busy || rationale.trim().length < 3}>
              {busy.busy ? 'Saving…' : `Confirm ${ACTION_LABELS[action].toLowerCase()}`}
            </button>
            <button type="button" className="small" onClick={() => setAction(null)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </li>
  );
}
