import { useState } from 'react';
import { ErrorNote, Field, OriginBadge, Panel, formatDate } from '../components';
import { Link } from '../router';
import { useMeta } from '../main';
import { useBusy } from '../hooks';
import { patch } from '../api';
import type { Overview } from '../types';
import { EVIDENCE_TYPE_LABELS, PROJECT_STAGE_LABELS, WORKFLOW_LABELS } from '@shared/domain';

const AWAITING_KIND_LABELS: Record<string, string> = {
  decision: 'Decision',
  deliverable_version: 'Deliverable',
  required_correction: 'Correction',
};

export function OverviewPage({ overview, reload }: { overview: Overview; reload: () => void }): React.ReactElement {
  const meta = useMeta();
  const { project } = overview;
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(project);
  const busy = useBusy();

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const result = await busy.run(() =>
      patch(`/projects/${project.id}`, {
        name: form.name,
        description: form.description,
        stage: form.stage,
        targetUser: form.targetUser,
        buyer: form.buyer,
        problemStatement: form.problemStatement,
        currentCapabilities: form.currentCapabilities,
        myContribution: form.myContribution,
        constraints: form.constraints,
      }),
    );
    if (result !== undefined) {
      setEditing(false);
      reload();
    }
  };

  const waiting = overview.awaiting.length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{project.name}</h1>
          <div className="row small muted" style={{ marginTop: 'var(--s2)', gap: 'var(--s3)' }}>
            <span>{PROJECT_STAGE_LABELS[project.stage]}</span>
            {project.synthetic ? (
              <>
                <span aria-hidden="true">·</span>
                <span>Synthetic demo project</span>
              </>
            ) : null}
            <span aria-hidden="true">·</span>
            <span>{overview.counts.runs} run{overview.counts.runs === 1 ? '' : 's'}</span>
          </div>
          <p className="sub">{project.description || 'No description recorded.'}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm(project);
            setEditing((v) => !v);
          }}
        >
          {editing ? 'Cancel edit' : 'Edit record'}
        </button>
      </div>

      <div className="readout">
        <div>
          <div className="figure">{overview.evidence.total}</div>
          <div className="caption">Evidence sources</div>
        </div>
        <div>
          <div className="figure">{overview.counts.findings}</div>
          <div className="caption">Findings</div>
        </div>
        <div>
          <div className={overview.counts.unverifiedCitations > 0 ? 'figure is-alert' : 'figure'}>
            {overview.counts.unverifiedCitations}
          </div>
          <div className="caption">Citations not verified</div>
        </div>
        <div>
          <div className={waiting > 0 ? 'figure is-attention' : 'figure'}>{waiting}</div>
          <div className="caption">Awaiting you</div>
        </div>
      </div>

      {waiting > 0 ? (
        <section className="attention" aria-labelledby="needs-you">
          <h4 id="needs-you">What needs you</h4>
          <p className="lede">{overview.recommendedNextAction.action}</p>
          <p className="why">{overview.recommendedNextAction.why}</p>
          <ul className="queue">
            {overview.awaiting.slice(0, 6).map((item) => (
              <li key={item.id}>
                <span className="kind">{AWAITING_KIND_LABELS[item.kind] ?? item.kind}</span>
                <span className="what">
                  {item.primary}
                  {item.secondary ? <div className="tiny muted">{item.secondary}</div> : null}
                </span>
                <Link to={item.href.replace(/^#/u, '')}>Open</Link>
              </li>
            ))}
          </ul>
          {waiting > 6 ? <p className="tiny muted" style={{ marginTop: 'var(--s3)' }}>and {waiting - 6} more.</p> : null}
        </section>
      ) : (
        <section className="section">
          <header>
            <div>
              <h2>Recommended next action</h2>
              <p>Computed from the record in code, not by a model.</p>
            </div>
            <Link to={overview.recommendedNextAction.href.replace(/^#/u, '')} className="btn">
              Go
            </Link>
          </header>
          <p style={{ fontWeight: 550 }}>{overview.recommendedNextAction.action}</p>
          <p className="small muted" style={{ maxWidth: 'var(--measure)' }}>
            {overview.recommendedNextAction.why}
          </p>
        </section>
      )}

      {editing ? (
        <Panel title="Project record" description="The accepted project context used to build every run snapshot.">
          <form onSubmit={save} className="col">
            <div className="grid-2">
              <Field label="Name">
                <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <Field label="Stage">
                <select
                  value={form.stage}
                  onChange={(e) => setForm({ ...form, stage: e.target.value as typeof form.stage })}
                >
                  {meta.stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Description">
              <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <div className="grid-2">
              <Field label="Target user">
                <textarea value={form.targetUser} onChange={(e) => setForm({ ...form, targetUser: e.target.value })} />
              </Field>
              <Field label="Buyer">
                <textarea value={form.buyer} onChange={(e) => setForm({ ...form, buyer: e.target.value })} />
              </Field>
            </div>
            <Field label="Problem statement">
              <textarea
                value={form.problemStatement}
                onChange={(e) => setForm({ ...form, problemStatement: e.target.value })}
              />
            </Field>
            <div className="grid-2">
              <Field label="Current capabilities">
                <textarea
                  value={form.currentCapabilities}
                  onChange={(e) => setForm({ ...form, currentCapabilities: e.target.value })}
                />
              </Field>
              <Field label="My contribution">
                <textarea
                  value={form.myContribution}
                  onChange={(e) => setForm({ ...form, myContribution: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Constraints">
              <textarea value={form.constraints} onChange={(e) => setForm({ ...form, constraints: e.target.value })} />
            </Field>
            {busy.error ? <ErrorNote error={busy.error} /> : null}
            <div className="row">
              <button type="submit" className="primary" disabled={busy.busy}>
                {busy.busy ? 'Saving…' : 'Save record'}
              </button>
              <button type="button" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          </form>
        </Panel>
      ) : (
        <section className="section">
          <header>
            <div>
              <h2>The record</h2>
              <p>The project owner&rsquo;s statement of the work. It is context, not verified evidence.</p>
            </div>
          </header>
          <dl className="record">
            <dt>Problem</dt>
            <RecordValue value={project.problemStatement} />
            <dt>Target user</dt>
            <RecordValue value={project.targetUser} />
            <dt>Buyer</dt>
            <RecordValue value={project.buyer} empty="Not established." />
            <dt>Implemented today</dt>
            <RecordValue value={project.currentCapabilities} />
            <dt>Constraints</dt>
            <RecordValue value={project.constraints} empty="None recorded." />
            <dt>My contribution</dt>
            <RecordValue value={project.myContribution} />
          </dl>
        </section>
      )}

      <section className="section">
        <header>
          <div>
            <h2>Accepted direction</h2>
            <p>Only what you have accepted. Agents propose; they cannot accept.</p>
          </div>
          <Link to={`/projects/${project.id}/decisions`} className="btn">
            Decisions
          </Link>
        </header>
        {overview.acceptedDirection.length === 0 ? (
          <p className="small muted">
            Nothing accepted yet, so the agents have no accepted direction to work from.
          </p>
        ) : (
          <ul className="none col" style={{ gap: 'var(--s3)', maxWidth: 'var(--measure)' }}>
            {overview.acceptedDirection.map((decision) => (
              <li key={decision.id}>
                <div>{decision.text}</div>
                <div className="tiny muted">
                  v{decision.version} · accepted {formatDate(decision.updatedAt)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid-2">
        <section className="section">
          <header>
            <div>
              <h2>Evidence</h2>
            </div>
            <Link to={`/projects/${project.id}/evidence`} className="btn">
              Open
            </Link>
          </header>
          <dl className="kv">
            <dt>Sources</dt>
            <dd>{overview.evidence.total}</dd>
            <dt>By type</dt>
            <dd>
              {overview.evidence.byType.length === 0
                ? '—'
                : overview.evidence.byType
                    .map(
                      (row) =>
                        `${EVIDENCE_TYPE_LABELS[row.type as keyof typeof EVIDENCE_TYPE_LABELS] ?? row.type}: ${row.count}`,
                    )
                    .join(', ')}
            </dd>
            <dt>Truncated</dt>
            <dd>
              {overview.evidence.truncated === 0 ? (
                <span className="state is-quiet">none</span>
              ) : (
                <span className="state is-attention">
                  {overview.evidence.truncated} — outputs may not claim a complete review of these
                </span>
              )}
            </dd>
            <dt>Not fetched</dt>
            <dd>{overview.evidence.unfetched} URL reference(s)</dd>
            <dt>Instruction-flagged</dt>
            <dd>
              {overview.evidence.instructionFlagged === 0 ? (
                <span className="state is-quiet">none</span>
              ) : (
                <span className="state is-attention">
                  {overview.evidence.instructionFlagged} — contains text aimed at the assistant, treated as data
                </span>
              )}
            </dd>
          </dl>
        </section>

        <section className="section">
          <header>
            <div>
              <h2>Latest run</h2>
            </div>
            {overview.latestRun ? (
              <Link to={`/projects/${project.id}/runs/${overview.latestRun.id}`} className="btn">
                Open
              </Link>
            ) : (
              <Link to={`/projects/${project.id}/workflows`} className="btn">
                Start one
              </Link>
            )}
          </header>
          {overview.latestRun ? (
            <dl className="kv">
              <dt>Workflow</dt>
              <dd>{WORKFLOW_LABELS[overview.latestRun.workflow]}</dd>
              <dt>Status</dt>
              <dd>
                <span
                  className={
                    overview.latestRun.status === 'completed'
                      ? 'state is-ok'
                      : overview.latestRun.status === 'failed' || overview.latestRun.status === 'interrupted'
                        ? 'state is-alert'
                        : 'state'
                  }
                >
                  {overview.latestRun.status}
                </span>
              </dd>
              <dt>Origin</dt>
              <dd>
                <OriginBadge
                  origin={overview.latestRun.outputOrigin}
                  title={meta.outputOriginLabels[overview.latestRun.outputOrigin]}
                />
              </dd>
              <dt>Started</dt>
              <dd>{formatDate(overview.latestRun.startedAt ?? overview.latestRun.createdAt)}</dd>
              <dt>Checks</dt>
              <dd>
                {overview.latestRunChecks.length === 0 ? (
                  <span className="state is-quiet">not run</span>
                ) : overview.latestRunChecks.some((c) => c.status === 'fail') ? (
                  <span className="state is-alert">
                    {overview.latestRunChecks.filter((c) => c.status === 'fail').length} of{' '}
                    {overview.latestRunChecks.length} failed
                  </span>
                ) : (
                  <span className="state is-ok">all {overview.latestRunChecks.length} passed</span>
                )}
              </dd>
            </dl>
          ) : (
            <p className="small muted">No runs yet.</p>
          )}
        </section>
      </div>

      {overview.openAssumptions.length > 0 ? (
        <section className="section">
          <header>
            <div>
              <h2>Open assumptions</h2>
              <p>Agents propose these; you decide what gets tested.</p>
            </div>
          </header>
          <table>
            <thead>
              <tr>
                <th scope="col">Assumption</th>
                <th scope="col" style={{ width: '6rem' }}>
                  Priority
                </th>
              </tr>
            </thead>
            <tbody>
              {overview.openAssumptions.slice(0, 8).map((assumption) => (
                <tr key={assumption.id}>
                  <td>{assumption.text}</td>
                  <td>
                    <span className={assumption.priority === 'high' ? 'state is-attention' : 'state is-quiet'}>
                      {assumption.priority}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <section className="section">
        <header>
          <div>
            <h4 style={{ marginBottom: 'var(--s1)' }}>Reference</h4>
            <h2>What the agents may and may not do</h2>
          </div>
        </header>
        <div className="grid-2">
          <div>
            <h4>May</h4>
            <ul className="clean small">
              {meta.permissions.may.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div>
            <h4>May not</h4>
            <ul className="clean small">
              {meta.permissions.mayNot.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
        <div className="divider" />
        <h4>Evidence handling</h4>
        <ul className="clean small">
          {meta.permissions.evidenceRules.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </>
  );
}

function RecordValue({ value, empty = 'Not recorded.' }: { value: string; empty?: string }): React.ReactElement {
  return value.trim() === '' ? <dd className="empty-value">{empty}</dd> : <dd>{value}</dd>;
}
