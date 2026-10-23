import { useState } from 'react';
import { Badge, Field, OriginBadge, Panel, RunStatusBadge, Stat, formatDate } from '../components';
import { Link } from '../router';
import { useMeta } from '../main';
import { useBusy } from '../hooks';
import { patch } from '../api';
import type { Overview } from '../types';
import { PROJECT_STAGE_LABELS, WORKFLOW_LABELS } from '@shared/domain';
import { EVIDENCE_TYPE_LABELS } from '@shared/domain';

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

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            {project.name} {project.synthetic ? <Badge tone="warn">synthetic demo</Badge> : null}
          </h1>
          <p className="sub">{project.description || 'No description recorded.'}</p>
        </div>
        <div className="row">
          <Badge tone="info">{PROJECT_STAGE_LABELS[project.stage]}</Badge>
          <button type="button" onClick={() => { setForm(project); setEditing((v) => !v); }}>
            {editing ? 'Cancel edit' : 'Edit project record'}
          </button>
        </div>
      </div>

      <div className="grid-3">
        <Stat value={overview.evidence.total} label="Evidence sources" />
        <Stat value={overview.counts.findings} label="Findings recorded" />
        <Stat
          value={overview.counts.unverifiedCitations}
          label="Citations not verified"
          tone={overview.counts.unverifiedCitations > 0 ? 'danger' : undefined}
        />
        <Stat
          value={overview.awaiting.length}
          label="Items awaiting your decision"
          tone={overview.awaiting.length > 0 ? 'warn' : undefined}
        />
      </div>

      <Panel
        title="Recommended next action"
        description="Computed from the record in code, not by a model."
        actions={<Link to={overview.recommendedNextAction.href.replace(/^#/u, '')} className="btn">Go</Link>}
      >
        <p>
          <strong>{overview.recommendedNextAction.action}</strong>
        </p>
        <p className="small muted">{overview.recommendedNextAction.why}</p>
      </Panel>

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
            <div className="row">
              <button type="submit" className="primary" disabled={busy.busy}>
                {busy.busy ? 'Saving…' : 'Save project record'}
              </button>
              <button type="button" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          </form>
        </Panel>
      ) : (
        <div className="grid-2">
          <Panel title="Current objective and context">
            <dl className="kv">
              <dt>Problem</dt>
              <dd>{project.problemStatement || <span className="muted">Not recorded.</span>}</dd>
              <dt>Target user</dt>
              <dd>{project.targetUser || <span className="muted">Not recorded.</span>}</dd>
              <dt>Buyer</dt>
              <dd>{project.buyer || <span className="muted">Not established.</span>}</dd>
              <dt>Implemented today</dt>
              <dd>{project.currentCapabilities || <span className="muted">Not recorded.</span>}</dd>
              <dt>Constraints</dt>
              <dd>{project.constraints || <span className="muted">None recorded.</span>}</dd>
              <dt>My contribution</dt>
              <dd>{project.myContribution || <span className="muted">Not recorded.</span>}</dd>
            </dl>
          </Panel>

          <Panel
            title="Accepted direction"
            description="Only decisions you have accepted. Agents can propose; they cannot accept."
            actions={<Link to={`/projects/${project.id}/decisions`} className="btn">Decisions</Link>}
          >
            {overview.acceptedDirection.length === 0 ? (
              <p className="muted small">No accepted decisions yet. The agents have no accepted direction to work from.</p>
            ) : (
              <ul className="clean">
                {overview.acceptedDirection.map((decision) => (
                  <li key={decision.id}>
                    {decision.text}
                    <div className="tiny muted">
                      v{decision.version} · accepted · {formatDate(decision.updatedAt)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}

      <div className="grid-2">
        <Panel
          title="Evidence summary"
          actions={<Link to={`/projects/${project.id}/evidence`} className="btn">Evidence</Link>}
        >
          <dl className="kv">
            <dt>Sources</dt>
            <dd>{overview.evidence.total}</dd>
            <dt>By type</dt>
            <dd>
              {overview.evidence.byType.length === 0
                ? '—'
                : overview.evidence.byType
                    .map((row) => `${EVIDENCE_TYPE_LABELS[row.type as keyof typeof EVIDENCE_TYPE_LABELS] ?? row.type}: ${row.count}`)
                    .join(', ')}
            </dd>
            <dt>Truncated</dt>
            <dd>
              {overview.evidence.truncated}
              {overview.evidence.truncated > 0 ? (
                <span className="small muted"> — outputs must not claim a complete review of these</span>
              ) : null}
            </dd>
            <dt>Not fetched</dt>
            <dd>{overview.evidence.unfetched} URL reference(s)</dd>
            <dt>Unsupported</dt>
            <dd>{overview.evidence.unsupported}</dd>
            <dt>Instruction-flagged</dt>
            <dd>
              {overview.evidence.instructionFlagged}
              {overview.evidence.instructionFlagged > 0 ? (
                <span className="small muted"> — contains text aimed at the assistant; treated as data</span>
              ) : null}
            </dd>
          </dl>
        </Panel>

        <Panel
          title="Latest run"
          actions={
            overview.latestRun ? (
              <Link to={`/projects/${project.id}/runs/${overview.latestRun.id}`} className="btn">
                Open run
              </Link>
            ) : (
              <Link to={`/projects/${project.id}/workflows`} className="btn">
                Start a run
              </Link>
            )
          }
        >
          {overview.latestRun ? (
            <>
              <div className="row">
                <RunStatusBadge status={overview.latestRun.status} />
                <OriginBadge
                  origin={overview.latestRun.outputOrigin}
                  title={meta.outputOriginLabels[overview.latestRun.outputOrigin]}
                />
                <Badge mono>{overview.latestRun.id}</Badge>
              </div>
              <dl className="kv" style={{ marginTop: '0.6rem' }}>
                <dt>Workflow</dt>
                <dd>{WORKFLOW_LABELS[overview.latestRun.workflow]}</dd>
                <dt>Started</dt>
                <dd>{formatDate(overview.latestRun.startedAt ?? overview.latestRun.createdAt)}</dd>
                <dt>Checks</dt>
                <dd>
                  {overview.latestRunChecks.length === 0
                    ? '—'
                    : overview.latestRunChecks
                        .map((check) => `${check.name.replace(/_/gu, ' ')}: ${check.status}`)
                        .join(' · ')}
                </dd>
              </dl>
            </>
          ) : (
            <p className="muted small">No runs yet.</p>
          )}
        </Panel>
      </div>

      <Panel
        title="Awaiting your decision"
        description="Agent output is never accepted automatically."
      >
        {overview.awaiting.length === 0 ? (
          <p className="muted small">Nothing is waiting on you.</p>
        ) : (
          <ul className="none col" style={{ gap: '0.5rem' }}>
            {overview.awaiting.slice(0, 12).map((item) => (
              <li key={item.id} className="panel flat" style={{ padding: '0.6rem 0.8rem' }}>
                <div className="row">
                  <Badge tone={item.kind === 'required_correction' ? 'danger' : 'warn'}>{item.label}</Badge>
                  <div className="spacer" />
                  <Link to={item.href.replace(/^#/u, '')}>Open</Link>
                </div>
                <p className="small" style={{ marginTop: '0.35rem' }}>
                  {item.detail}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid-2">
        <Panel title="Open assumptions" description="Agents propose these; you decide what gets tested.">
          {overview.openAssumptions.length === 0 ? (
            <p className="muted small">No open assumptions recorded.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th scope="col">Assumption</th>
                  <th scope="col">Priority</th>
                </tr>
              </thead>
              <tbody>
                {overview.openAssumptions.slice(0, 8).map((assumption) => (
                  <tr key={assumption.id}>
                    <td>{assumption.text}</td>
                    <td>
                      <Badge tone={assumption.priority === 'high' ? 'danger' : assumption.priority === 'medium' ? 'warn' : 'neutral'}>
                        {assumption.priority}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="What the agents may and may not do">
          <h4>May</h4>
          <ul className="clean small">
            {meta.permissions.may.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <h4 style={{ marginTop: '0.75rem' }}>May not</h4>
          <ul className="clean small">
            {meta.permissions.mayNot.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <div className="divider" />
          <h4>Evidence handling</h4>
          <ul className="clean small">
            {meta.permissions.evidenceRules.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
