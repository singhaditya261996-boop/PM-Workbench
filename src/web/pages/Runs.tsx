import { useState } from 'react';
import { useApi, useBusy, usePolling } from '../hooks';
import { post } from '../api';
import {
  Badge,
  ClaimLabelBadge,
  Empty,
  ErrorNote,
  Loading,
  OriginBadge,
  Section,
  ProposedPlanBanner,
  RunStatusBadge,
  StageStatusBadge,
  duration,
  formatDate,
} from '../components';
import { OutputView } from '../OutputView';
import { SourcePanel } from '../SourcePanel';
import { Link } from '../router';
import { useMeta } from '../main';
import type { Run, RunDetail, RunSummary } from '../types';
import { AGENT_LABELS, CHECK_LABELS, CHECK_PHASE_LABELS, RUN_MODE_LABELS, WORKFLOW_LABELS } from '@shared/domain';
import type { CheckPhase, RunCheckResult } from '@shared/domain';

export function RunsPage({ projectId }: { projectId: string }): React.ReactElement {
  const { data, error, loading, reload } = useApi<{ runs: RunSummary[] }>(`/projects/${projectId}/runs`);
  const meta = useMeta();
  usePolling(Boolean(data?.runs.some((r) => r.status === 'running' || r.status === 'queued')), 1500, reload);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Run history</h1>
          <p className="sub">
            Every run keeps its snapshot, its stages and attempts, its errors, its usage and the origin of its output.
          </p>
        </div>
        <Link to={`/projects/${projectId}/workflows`} className="btn">
          New run
        </Link>
      </div>

      {loading && !data ? <Loading what="runs" /> : null}
      {error ? <ErrorNote error={error} onRetry={reload} /> : null}

      {data ? (
        data.runs.length === 0 ? (
          <Empty>
            <p>No runs yet.</p>
            <Link to={`/projects/${projectId}/workflows`}>Set up the first one</Link>
          </Empty>
        ) : (
          <Section title={`${data.runs.length} run${data.runs.length === 1 ? '' : 's'}`}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Run</th>
                  <th scope="col">Workflow and mode</th>
                  <th scope="col">Status</th>
                  <th scope="col">Origin</th>
                  <th scope="col">Stages</th>
                  <th scope="col">Started</th>
                </tr>
              </thead>
              <tbody>
                {data.runs.map((run) => (
                  <tr key={run.id}>
                    <td>
                      <Link to={`/projects/${projectId}/runs/${run.id}`} className="mono">
                        {run.id}
                      </Link>
                      <div className="tiny muted">
                        snapshot <span className="mono">{run.snapshotId}</span>
                      </div>
                    </td>
                    <td className="small">
                      {WORKFLOW_LABELS[run.workflow]}
                      <div className="tiny muted">{RUN_MODE_LABELS[run.mode].split(' — ')[0]}</div>
                    </td>
                    <td>
                      <RunStatusBadge status={run.status} />
                      {run.error ? <div className="tiny muted">{run.error.slice(0, 80)}</div> : null}
                    </td>
                    <td>
                      <OriginBadge origin={run.outputOrigin} title={meta.outputOriginLabels[run.outputOrigin]} />
                    </td>
                    <td className="small">
                      {run.stageSummary.filter((s) => s.status === 'completed').length}/{run.stageSummary.length}
                    </td>
                    <td className="small muted nowrap">{formatDate(run.startedAt ?? run.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        )
      ) : null}
    </>
  );
}

export function RunDetailPage({
  projectId,
  runId,
  onChanged,
}: {
  projectId: string;
  runId: string;
  onChanged: () => void;
}): React.ReactElement {
  const meta = useMeta();
  const { data, error, loading, reload } = useApi<RunDetail & { run: Run & { running: boolean } }>(`/runs/${runId}`);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const busy = useBusy();

  const active = data?.run.status === 'running' || data?.run.status === 'queued';
  usePolling(Boolean(active), 1200, () => {
    reload();
    onChanged();
  });

  if (loading && !data) return <Loading what="the run" />;
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!data) return <Loading what="the run" />;

  const { run, stages, checks, findings, snapshot, deliverableVersions, metrics } = data;
  const failedChecks = checks.filter((c) => c.status === 'fail');
  const phases = [...new Set(checks.map((c) => c.phase))] as CheckPhase[];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Run {run.id}</h1>
          <p className="sub">
            {WORKFLOW_LABELS[run.workflow]} · {RUN_MODE_LABELS[run.mode]}
          </p>
        </div>
        <div className="row">
          <RunStatusBadge status={run.status} />
          <OriginBadge origin={run.outputOrigin} title={meta.outputOriginLabels[run.outputOrigin]} />
          {active ? (
            <button
              type="button"
              onClick={async () => {
                await busy.run(() => post(`/runs/${run.id}/cancel`));
                reload();
              }}
              disabled={busy.busy}
            >
              Cancel run
            </button>
          ) : null}
          {run.status === 'failed' || run.status === 'interrupted' || run.status === 'cancelled' ? (
            <button
              type="button"
              className="primary"
              onClick={async () => {
                await busy.run(() => post(`/runs/${run.id}/retry`));
                reload();
                onChanged();
              }}
              disabled={busy.busy}
            >
              Retry from the failed stage
            </button>
          ) : null}
        </div>
      </div>

      {busy.error ? <ErrorNote error={busy.error} /> : null}
      <ProposedPlanBanner workflow={run.workflow} mode={run.mode} />
      {run.error ? (
        <div className={`banner ${run.status === 'failed' || run.status === 'interrupted' ? 'danger' : 'info'}`}>
          <strong>{run.status === 'interrupted' ? 'Interrupted.' : run.status === 'failed' ? 'Run failed.' : 'Note.'}</strong>{' '}
          {run.error}
        </div>
      ) : null}

      <div className="grid-2">
        <Section title="Run record">
          <dl className="kv">
            <dt>Status</dt>
            <dd>
              <RunStatusBadge status={run.status} />
            </dd>
            <dt>Output origin</dt>
            <dd>{meta.outputOriginLabels[run.outputOrigin]}</dd>
            <dt>Provider / model</dt>
            <dd>
              <span className="mono">{run.provider}</span> / <span className="mono">{run.model}</span>
            </dd>
            <dt>Versions</dt>
            <dd>
              workflow v{run.workflowVersion}, prompts v{run.promptVersion}
            </dd>
            <dt>Created</dt>
            <dd>{formatDate(run.createdAt)}</dd>
            <dt>Duration</dt>
            <dd>{duration(run.startedAt, run.endedAt)}</dd>
            <dt>Usage</dt>
            <dd>
              {run.usage ? (
                <>
                  {(run.usage.inputTokens ?? 0).toLocaleString('en-GB')} in /{' '}
                  {(run.usage.outputTokens ?? 0).toLocaleString('en-GB')} out tokens
                  {typeof run.usage.cacheReadInputTokens === 'number' ||
                  typeof run.usage.cacheWriteInputTokens === 'number' ? (
                    <div className="small muted">
                      Prompt cache: {(run.usage.cacheReadInputTokens ?? 0).toLocaleString('en-GB')} read,{' '}
                      {(run.usage.cacheWriteInputTokens ?? 0).toLocaleString('en-GB')} written. Reads are charged at a
                      fraction of fresh input.
                    </div>
                  ) : null}
                </>
              ) : (
                'No provider usage recorded (demo mode records none).'
              )}
            </dd>
            <dt>Question</dt>
            <dd>{run.inputs.question || <span className="muted">none</span>}</dd>
            <dt>Constraints</dt>
            <dd>{run.inputs.constraints || <span className="muted">none</span>}</dd>
            {run.inputs.featureIdea ? (
              <>
                <dt>Feature idea</dt>
                <dd>{run.inputs.featureIdea}</dd>
              </>
            ) : null}
            {run.inputs.intendedBehaviour ? (
              <>
                <dt>Intended behaviour</dt>
                <dd>{run.inputs.intendedBehaviour}</dd>
              </>
            ) : null}
          </dl>
        </Section>

        <Section title="Snapshot" description="Exactly what this run was given. It never changes.">
          {snapshot ? (
            <>
              <p className="small muted mono">{snapshot.id}</p>
              <p className="small">
                {snapshot.sourceRefs.length} source(s), {snapshot.acceptedDecisionIds.length} accepted decision(s),
                project stage <strong>{snapshot.projectFields.stage}</strong>.
              </p>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Source</th>
                    <th scope="col">Hash</th>
                    <th scope="col">State</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.sourceRefs.map((ref) => (
                    <tr key={ref.id}>
                      <td>
                        <button type="button" className="quiet small" onClick={() => setSource(ref.id)}>
                          {ref.title}
                        </button>
                        <div className="tiny muted mono">{ref.id}</div>
                      </td>
                      <td className="mono tiny">{ref.contentHash.slice(0, 10)}</td>
                      <td className="small">
                        {ref.truncated ? <Badge tone="warn">truncated</Badge> : <span className="muted">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {run.budgetNotes.length > 0 ? (
                <>
                  <div className="divider" />
                  <h4>Context budget</h4>
                  <ul className="clean small">
                    {run.budgetNotes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </>
              ) : null}
            </>
          ) : (
            <p className="muted small">Snapshot missing.</p>
          )}
        </Section>
      </div>

      <Section
        title="Stages"
        description="Real status only. Nothing is simulated, and a stage that has not run says so."
      >
        <div className="stage-list">
          {stages.map((stage) => (
            <div key={stage.id}>
              <div className={`stage ${stage.status}`}>
                <span className="dot" aria-hidden="true" />
                <div>
                  <div className="title">{stage.title}</div>
                  <div className="agent">
                    {AGENT_LABELS[stage.agent]}
                    {stage.attempts.length > 1 ? ` · ${stage.attempts.length} attempts` : ''}
                    {stage.startedAt && stage.endedAt ? ` · ${duration(stage.startedAt, stage.endedAt)}` : ''}
                  </div>
                  {stage.error && stage.status === 'failed' ? (
                    <div className="small" style={{ color: 'var(--danger)' }}>
                      {stage.error}
                    </div>
                  ) : null}
                  {stage.error && stage.status === 'completed' ? (
                    <div className="tiny muted">{stage.error}</div>
                  ) : null}
                </div>
                <div className="row">
                  {stage.origin ? <OriginBadge origin={stage.origin} /> : null}
                  <StageStatusBadge status={stage.status} />
                  {stage.output !== null ? (
                    <button
                      type="button"
                      className="small"
                      aria-expanded={expanded === stage.id}
                      onClick={() => setExpanded(expanded === stage.id ? null : stage.id)}
                    >
                      {expanded === stage.id ? 'Hide output' : 'View output'}
                    </button>
                  ) : null}
                </div>
              </div>
              {expanded === stage.id ? (
                <div className="panel flat" style={{ marginTop: '0.4rem' }}>
                  {stage.attempts.length > 0 ? (
                    <details style={{ marginBottom: '0.5rem' }}>
                      <summary className="small muted">Attempts ({stage.attempts.length})</summary>
                      <ul className="clean small">
                        {stage.attempts.map((attempt) => (
                          <li key={attempt.attempt}>
                            Attempt {attempt.attempt}: {attempt.outcome}
                            {attempt.error ? ` — ${attempt.error}` : ''}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                  <OutputView value={stage.output} onOpenSource={setSource} />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="Deterministic checks"
        description="These run in code before the Review agent and their results are given to it as facts. They run again once the deliverables are drafted, because their citations do not exist during the first pass."
      >
        {checks.length === 0 ? (
          <p className="muted small">The checks stage has not run yet.</p>
        ) : (
          phases.map((phase) => (
            <section key={phase} style={{ marginBottom: '1rem' }}>
              {phases.length > 1 ? <h4>{CHECK_PHASE_LABELS[phase]}</h4> : null}
              <CheckTable checks={checks.filter((c) => c.phase === phase)} />
            </section>
          ))
        )}
        {failedChecks.length > 0 ? (
          <div className="banner danger" style={{ marginTop: '0.75rem' }}>
            <strong>{failedChecks.length} check(s) failed.</strong> The affected findings are marked, and any failure
            in the pass before review was given to the Review agent as fact. They must be corrected before this output
            is used.
          </div>
        ) : null}
      </Section>

      {metrics ? (
        <Section
          title="Metrics computed in code"
          description="Parsed from the supplied results and calculated in TypeScript. The model never computes a number."
        >
          <div className="grid-3">
            <div className="stat">
              <div className="value">{metrics.metrics.passRate === null ? '—' : `${metrics.metrics.passRate}%`}</div>
              <div className="label">Pass rate</div>
            </div>
            <div className="stat">
              <div className="value">{metrics.metrics.totalCases}</div>
              <div className="label">Cases supplied</div>
            </div>
            <div className="stat">
              <div className="value">{metrics.metrics.unknown}</div>
              <div className="label">Excluded (no result)</div>
            </div>
            <div className="stat">
              <div className="value">{metrics.metrics.latency ? `${metrics.metrics.latency.p95} ms` : '—'}</div>
              <div className="label">p95 latency</div>
            </div>
          </div>
          <p className="small muted" style={{ marginTop: '0.5rem' }}>
            {metrics.metrics.passRateBasis}
          </p>
          <ul className="clean small">
            {metrics.metrics.limitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      <div className="grid-2">
        <Section
          title={`Findings from this run (${findings.length})`}
          actions={<Link to={`/projects/${projectId}/findings`} className="btn">All findings</Link>}
        >
          {findings.length === 0 ? (
            <p className="muted small">No findings recorded yet.</p>
          ) : (
            <ul className="none col" style={{ gap: '0.4rem' }}>
              {findings.slice(0, 8).map((finding) => (
                <li key={finding.id} className="small">
                  <div className="row" style={{ gap: '0.3rem' }}>
                    <ClaimLabelBadge label={finding.label} />
                    {finding.excerptVerification === 'not_verified' ? (
                      <Badge tone="danger">citation not verified</Badge>
                    ) : null}
                    {finding.excerptVerification === 'unverifiable' ? (
                      <Badge tone="warn">quoted beyond the admitted text</Badge>
                    ) : null}
                  </div>
                  {finding.claim}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          title="Deliverable drafts from this run"
          actions={<Link to={`/projects/${projectId}/deliverables`} className="btn">Deliverables</Link>}
        >
          {deliverableVersions.length === 0 ? (
            <p className="muted small">No deliverable was drafted by this run.</p>
          ) : (
            <ul className="clean small">
              {deliverableVersions.map((version) => (
                <li key={version.versionId}>
                  <Link to={`/projects/${projectId}/deliverables/${version.deliverableId}`}>{version.title}</Link> v
                  {version.version} <Badge>{version.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      {source ? <SourcePanel sourceId={source} onClose={() => setSource(null)} /> : null}
    </>
  );
}


function CheckTable({ checks }: { checks: RunCheckResult[] }): React.ReactElement {
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">Check</th>
          <th scope="col">Result</th>
          <th scope="col">Checked</th>
          <th scope="col">Issues</th>
        </tr>
      </thead>
      <tbody>
        {checks.map((check) => (
          <tr key={`${check.phase}-${check.name}`}>
            <td>{CHECK_LABELS[check.name]}</td>
            <td>
              <Badge tone={check.status === 'pass' ? 'ok' : check.status === 'fail' ? 'danger' : 'neutral'}>
                {check.status}
              </Badge>
            </td>
            <td className="num">{check.checked}</td>
            <td className="small">
              {check.issues.length === 0 ? (
                <span className="muted">none</span>
              ) : (
                <ul className="clean">
                  {check.issues.map((issue, index) => (
                    <li key={index} style={{ color: issue.severity === 'error' ? 'var(--danger)' : undefined }}>
                      {issue.message}
                    </li>
                  ))}
                </ul>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
