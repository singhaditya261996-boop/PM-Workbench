import { useMemo, useState } from 'react';
import { useApi, useBusy } from '../hooks';
import { post } from '../api';
import { Badge, ErrorNote, Field, Loading, Section, ProcessingBadge, RunStatusBadge, formatDate } from '../components';
import { navigate, Link } from '../router';
import { useMeta } from '../main';
import type { EvidenceResponse, Run, RunSummary, WorkflowId } from '../types';
import type { DeliverableType, RunMode } from '@shared/domain';
import { WORKFLOW_LABELS } from '@shared/domain';
import { demoScenario } from '@shared/demo';

export function WorkflowsPage({
  projectId,
  onChanged,
}: {
  projectId: string;
  onChanged: () => void;
}): React.ReactElement {
  const meta = useMeta();
  const evidence = useApi<EvidenceResponse>(`/projects/${projectId}/evidence`);
  const runs = useApi<{ runs: RunSummary[] }>(`/projects/${projectId}/runs`);
  const [workflow, setWorkflow] = useState<WorkflowId>('audit_project');
  const [mode, setMode] = useState<RunMode>('extract_and_audit');
  const [selected, setSelected] = useState<string[] | null>(null);
  const [question, setQuestion] = useState('');
  const [constraints, setConstraints] = useState('');
  const [featureIdea, setFeatureIdea] = useState('');
  const [intendedBehaviour, setIntendedBehaviour] = useState('');
  const [deliverableTypes, setDeliverableTypes] = useState<DeliverableType[] | null>(null);
  const busy = useBusy();

  const definition = meta.workflows.find((w) => w.id === workflow);
  const scenario = demoScenario(projectId, workflow);
  const applyScenario = (): void => {
    if (!scenario) return;
    setQuestion(scenario.question);
    setConstraints(scenario.constraints);
    setFeatureIdea(scenario.featureIdea);
    setIntendedBehaviour(scenario.intendedBehaviour);
  };
  const sources = evidence.data?.sources ?? [];
  const chosen = selected ?? sources.map((s) => s.id);
  const chosenDeliverables = deliverableTypes ?? definition?.defaultDeliverables ?? [];

  const originPreview = useMemo(() => {
    if (meta.mode === 'live') {
      return {
        tone: 'ok' as const,
        text: `Live: each agent stage will call ${meta.model} and the run will be recorded as live output.`,
      };
    }
    return {
      tone: 'warn' as const,
      text: 'Demo mode: stages replay a recorded live run where one exists, otherwise a hand-authored fixture. The run and every stage are labelled with that origin, and fixture output is never shown as agent work.',
    };
  }, [meta.mode, meta.model]);

  const start = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const created = await busy.run(() =>
      post<{ run: Run }>(`/projects/${projectId}/runs`, {
        workflow,
        mode,
        sourceIds: chosen,
        question,
        constraints,
        featureIdea,
        intendedBehaviour,
        deliverableTypes: chosenDeliverables,
      }),
    );
    if (created) {
      onChanged();
      navigate(`/projects/${projectId}/runs/${created.run.id}`);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Workflows</h1>
          <p className="sub">
            Each workflow is a fixed sequence of inspectable stages with validated outputs. Agents draft and propose;
            they never accept anything.
          </p>
        </div>
      </div>

      {scenario && meta.mode === 'demo' ? (
        <div className="banner info">
          <strong>Demo scenario available.</strong> Hand-authored fixtures for this project were written for:{' '}
          {scenario.label}.{' '}
          <button type="button" className="small" onClick={applyScenario}>
            Use these inputs
          </button>{' '}
          Any other inputs still run, but the replayed output would not match them, so a composed sample is shown
          instead.
        </div>
      ) : null}

      <Section title="1. Choose a workflow">
        <div className="grid-3">
          {meta.workflows.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              onClick={() => {
                setWorkflow(candidate.id);
                setMode(candidate.id === 'audit_project' ? 'extract_and_audit' : 'plan_from_the_start');
                setDeliverableTypes(null);
              }}
              aria-pressed={workflow === candidate.id}
              style={{
                display: 'block',
                textAlign: 'left',
                padding: '0.75rem 0.9rem',
                borderColor: workflow === candidate.id ? 'var(--accent)' : undefined,
                background: workflow === candidate.id ? 'var(--accent-soft)' : undefined,
              }}
            >
              <strong>{candidate.label}</strong>
              <div className="small muted" style={{ marginTop: '0.3rem', whiteSpace: 'normal' }}>
                {candidate.purpose}
              </div>
            </button>
          ))}
        </div>
      </Section>

      {definition ? (
        <form onSubmit={start}>
          <div className="grid-2">
            <Section title="2. What this run will produce" description={definition.labelling}>
              <ul className="clean small">
                {definition.produces.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <div className="divider" />
              <h4>Stages</h4>
              <ol className="clean small">
                {definition.stageTitles.map((stage) => (
                  <li key={stage.key}>
                    {stage.title} — <span className="muted">{stage.agent}</span>
                    {stage.parallelWith ? <span className="muted"> (runs in parallel)</span> : null}
                  </li>
                ))}
                {chosenDeliverables.map((type) => (
                  <li key={type}>
                    Draft deliverable — {meta.deliverables.find((d) => d.type === type)?.label ?? type}
                  </li>
                ))}
              </ol>
              <div className="divider" />
              <h4>Output origin before you run</h4>
              <div className={`banner ${originPreview.tone}`}>{originPreview.text}</div>
            </Section>

            <Section title="3. Mode, scope and constraints">
              <div className="col">
                <Field label="Mode" help="EXTRACT AND AUDIT describes what the evidence supports. PLAN FROM THE START proposes a plan and labels it as proposed throughout.">
                  <select value={mode} onChange={(e) => setMode(e.target.value as RunMode)}>
                    {meta.modes.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                {definition.inputFields.map((field) => {
                  const value =
                    field.field === 'question'
                      ? question
                      : field.field === 'constraints'
                        ? constraints
                        : field.field === 'featureIdea'
                          ? featureIdea
                          : intendedBehaviour;
                  const setter =
                    field.field === 'question'
                      ? setQuestion
                      : field.field === 'constraints'
                        ? setConstraints
                        : field.field === 'featureIdea'
                          ? setFeatureIdea
                          : setIntendedBehaviour;
                  return (
                    <Field key={String(field.field)} label={field.label} help={field.help}>
                      <textarea
                        value={value}
                        required={field.required}
                        onChange={(e) => setter(e.target.value)}
                        style={{ minHeight: field.multiline ? '4.5rem' : '2.5rem' }}
                      />
                    </Field>
                  );
                })}
                <fieldset>
                  <legend>Deliverables to draft</legend>
                  <div className="col" style={{ gap: '0.3rem' }}>
                    {meta.deliverables
                      .filter((config) => config.workflows.includes(workflow))
                      .map((config) => (
                        <label key={config.type} className="row small" style={{ gap: '0.4rem' }}>
                          <input
                            type="checkbox"
                            checked={chosenDeliverables.includes(config.type)}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...chosenDeliverables, config.type]
                                : chosenDeliverables.filter((t) => t !== config.type);
                              setDeliverableTypes(next);
                            }}
                          />
                          <span>
                            {config.label}{' '}
                            {config.validated ? null : <Badge tone="warn">template, not validated</Badge>}
                          </span>
                        </label>
                      ))}
                  </div>
                </fieldset>
              </div>
            </Section>
          </div>

          <Section
            title="4. Evidence for this run"
            description="A snapshot of exactly these sources and their content hashes is recorded with the run."
            actions={
              <div className="row">
                <button type="button" className="small" onClick={() => setSelected(sources.map((s) => s.id))}>
                  Select all
                </button>
                <button type="button" className="small" onClick={() => setSelected([])}>
                  Clear
                </button>
              </div>
            }
          >
            {evidence.loading && !evidence.data ? <Loading what="evidence" /> : null}
            {sources.length === 0 ? (
              <p className="muted small">
                No evidence yet. <Link to={`/projects/${projectId}/evidence`}>Add some first.</Link>
              </p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '2rem' }}>
                      <span className="tiny">Use</span>
                    </th>
                    <th scope="col">Source</th>
                    <th scope="col">Status</th>
                    <th scope="col">Size</th>
                  </tr>
                </thead>
                <tbody>
                  {sources.map((source) => (
                    <tr key={source.id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={chosen.includes(source.id)}
                          aria-label={`Include ${source.title}`}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...chosen, source.id]
                              : chosen.filter((id) => id !== source.id);
                            setSelected(next);
                          }}
                        />
                      </td>
                      <td>
                        {source.title}
                        <div className="tiny muted mono">{source.id}</div>
                      </td>
                      <td>
                        <ProcessingBadge status={source.processingStatus} />
                        {source.instructionScan?.suspicious ? (
                          <div className="tiny" style={{ color: 'var(--danger)' }}>
                            instruction-shaped text
                          </div>
                        ) : null}
                      </td>
                      <td className="num small">{source.content.length.toLocaleString('en-GB')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="divider" />
            <div className="row">
              <div className="small muted">
                {chosen.length} of {sources.length} sources selected. Per-run cap:{' '}
                {meta.budget.maxRunChars.toLocaleString('en-GB')} characters; anything beyond it is recorded as omitted.
              </div>
              <div className="spacer" />
              <button type="submit" className="primary" disabled={busy.busy || chosen.length === 0}>
                {busy.busy ? 'Starting…' : 'Start run'}
              </button>
            </div>
            {busy.error ? <ErrorNote error={busy.error} /> : null}
          </Section>
        </form>
      ) : null}

      <Section
        title="Recent runs"
        actions={<Link to={`/projects/${projectId}/runs`} className="btn">All runs</Link>}
      >
        {runs.data && runs.data.runs.length > 0 ? (
          <table>
            <thead>
              <tr>
                <th scope="col">Run</th>
                <th scope="col">Workflow</th>
                <th scope="col">Status</th>
                <th scope="col">Started</th>
              </tr>
            </thead>
            <tbody>
              {runs.data.runs.slice(0, 5).map((run) => (
                <tr key={run.id}>
                  <td>
                    <Link to={`/projects/${projectId}/runs/${run.id}`} className="mono">
                      {run.id}
                    </Link>
                  </td>
                  <td className="small">{WORKFLOW_LABELS[run.workflow]}</td>
                  <td>
                    <RunStatusBadge status={run.status} />
                  </td>
                  <td className="small muted nowrap">{formatDate(run.startedAt ?? run.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted small">No runs yet.</p>
        )}
      </Section>
    </>
  );
}
