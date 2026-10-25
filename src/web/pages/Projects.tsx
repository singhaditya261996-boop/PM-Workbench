import { useState } from 'react';
import { useApi, useBusy } from '../hooks';
import { del, post } from '../api';
import { ConfirmButton, Empty, ErrorNote, Field, Loading, Section, StateText } from '../components';
import { Link, navigate } from '../router';
import { useMeta } from '../main';
import type { ProjectsResponse } from '../types';
import { PROJECT_STAGE_LABELS } from '@shared/domain';

const BLANK = {
  name: '',
  description: '',
  stage: 'idea',
  targetUser: '',
  buyer: '',
  problemStatement: '',
  currentCapabilities: '',
  myContribution: '',
  constraints: '',
};

export function ProjectsPage(): React.ReactElement {
  const meta = useMeta();
  const { data, error, loading, reload } = useApi<ProjectsResponse>('/projects');
  const [form, setForm] = useState({ ...BLANK });
  const [open, setOpen] = useState(false);
  const busy = useBusy();

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const created = await busy.run(() => post<{ project: { id: string } }>('/projects', form));
    if (created) {
      setForm({ ...BLANK });
      setOpen(false);
      reload();
      navigate(`/projects/${created.project.id}`);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Projects</h1>
          <p className="sub">
            A project holds its own evidence, findings, decisions and deliverables. Nothing is shared between projects,
            and no project is ever written back to a repository.
          </p>
        </div>
        <button type="button" className="primary" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? 'Cancel' : 'New project'}
        </button>
      </div>

      {open ? (
        <Section title="New project" description="Only the name is required. Everything else can be filled in later.">
          <form onSubmit={submit} className="col">
            <div className="grid-2">
              <Field label="Name">
                <input
                  type="text"
                  value={form.name}
                  required
                  autoFocus
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </Field>
              <Field label="Stage">
                <select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>
                  {meta.stages.map((stage) => (
                    <option key={stage.id} value={stage.id}>
                      {stage.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Description" help="What the product or project is.">
              <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <div className="grid-2">
              <Field label="Target user" help="Who has the problem.">
                <textarea value={form.targetUser} onChange={(e) => setForm({ ...form, targetUser: e.target.value })} />
              </Field>
              <Field label="Buyer" help="Who would pay. Leave blank if unknown — unknown is a valid answer.">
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
              <Field label="Current capabilities" help="What exists today.">
                <textarea
                  value={form.currentCapabilities}
                  onChange={(e) => setForm({ ...form, currentCapabilities: e.target.value })}
                />
              </Field>
              <Field label="My contribution" help="Your own stated role. Recorded as a statement, never verified.">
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
              <button type="submit" className="primary" disabled={busy.busy || form.name.trim() === ''}>
                {busy.busy ? 'Creating…' : 'Create project'}
              </button>
              <button type="button" onClick={() => setOpen(false)}>
                Cancel
              </button>
            </div>
          </form>
        </Section>
      ) : null}

      {loading && !data ? <Loading what="projects" /> : null}
      {error ? <ErrorNote error={error} onRetry={reload} /> : null}

      {data ? (
        data.projects.length === 0 ? (
          <Empty>
            <p>No projects yet.</p>
            <p className="small">
              Create one, or run <span className="mono">npm run seed</span> to load the synthetic ReviewFlow demo.
            </p>
          </Empty>
        ) : (
          <Section title={`${data.projects.length} project${data.projects.length === 1 ? '' : 's'}`}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Project</th>
                  <th scope="col">Stage</th>
                  <th scope="col">Evidence</th>
                  <th scope="col">Created</th>
                  <th scope="col" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {data.projects.map((project) => (
                  <tr key={project.id}>
                    <td>
                      <Link to={`/projects/${project.id}`}>
                        <strong>{project.name}</strong>
                      </Link>
                      <div className="small muted" style={{ maxWidth: 'var(--measure)' }}>
                        {project.description.slice(0, 160) || 'No description.'}
                      </div>
                      {project.synthetic ? (
                        <div className="tiny">
                          <StateText tone="attention">synthetic</StateText>
                        </div>
                      ) : null}
                    </td>
                    <td className="small">{PROJECT_STAGE_LABELS[project.stage]}</td>
                    <td className="num">{project.evidenceCount}</td>
                    <td className="small muted nowrap">{new Date(project.createdAt).toLocaleDateString('en-GB')}</td>
                    <td>
                      <ConfirmButton
                        onConfirm={async () => {
                          await busy.run(() => del(`/projects/${project.id}`));
                          reload();
                        }}
                        confirmLabel="Delete permanently?"
                      >
                        Delete
                      </ConfirmButton>
                    </td>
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
