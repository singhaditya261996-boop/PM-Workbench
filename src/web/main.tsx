import { createRoot } from 'react-dom/client';
import { StrictMode, createContext, useContext } from 'react';
import '@fontsource-variable/ibm-plex-sans';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-serif/400.css';
import '@fontsource/ibm-plex-serif/600.css';
import './styles.css';
import { useApi } from './hooks';
import { Link, navigate, useRoute } from './router';
import { ErrorNote, Loading } from './components';
import type { Meta, Overview } from './types';
import { ProjectsPage } from './pages/Projects';
import { OverviewPage } from './pages/Overview';
import { EvidencePage } from './pages/Evidence';
import { WorkflowsPage } from './pages/Workflows';
import { RunDetailPage, RunsPage } from './pages/Runs';
import { FindingsPage } from './pages/Findings';
import { DeliverablesPage, DeliverableDetailPage } from './pages/Deliverables';
import { DecisionsPage } from './pages/Decisions';

const MetaContext = createContext<Meta | null>(null);

export function useMeta(): Meta {
  const meta = useContext(MetaContext);
  if (!meta) throw new Error('meta not loaded');
  return meta;
}

/**
 * The mode belongs in the page furniture, not in a card that interrupts the page. It is
 * permanent information, so it is set quietly — but it is never absent.
 */
function ModeStrip({ meta }: { meta: Meta }): React.ReactElement {
  const live = meta.mode === 'live';
  return (
    <div className={live ? 'mode-strip is-live' : 'mode-strip'} role="status">
      <span className="mode-tag">{live ? 'Live' : 'Demo'}</span>
      <span className="detail">
        {live ? (
          <>
            Agent stages call <span className="mono">{meta.model}</span>. Every run records its output origin.
          </>
        ) : (
          <>
            No API key configured, so agent stages replay recorded runs or hand-authored fixtures. Fixture output is
            never presented as agent work: each run and stage shows its origin.
          </>
        )}
      </span>
    </div>
  );
}

function Nav({ projectId, overview }: { projectId: string | null; overview: Overview | null }): React.ReactElement {
  const route = useRoute();
  const items = projectId
    ? [
        { to: `/projects/${projectId}`, label: 'Overview', exact: true },
        { to: `/projects/${projectId}/evidence`, label: 'Evidence', count: overview?.evidence.total },
        { to: `/projects/${projectId}/workflows`, label: 'Workflows' },
        { to: `/projects/${projectId}/findings`, label: 'Findings', count: overview?.counts.findings },
        { to: `/projects/${projectId}/deliverables`, label: 'Deliverables', count: overview?.counts.deliverables },
        {
          to: `/projects/${projectId}/decisions`,
          label: 'Decisions',
          count: overview?.awaiting.filter((a) => a.kind === 'decision').length,
        },
        { to: `/projects/${projectId}/runs`, label: 'Run history', count: overview?.counts.runs },
      ]
    : [];

  return (
    <nav className="nav" aria-label="Main">
      <Link to="/" className="" current={route.path === '/'}>
        Projects
      </Link>
      {projectId ? (
        <>
          <h4>{overview?.project.name ?? 'Project'}</h4>
          {items.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              current={item.exact ? route.path === item.to : route.path.startsWith(item.to)}
            >
              <span>{item.label}</span>
              {typeof item.count === 'number' && item.count > 0 ? <span className="count">{item.count}</span> : null}
            </Link>
          ))}
        </>
      ) : null}
    </nav>
  );
}

function Shell(): React.ReactElement {
  const route = useRoute();
  const meta = useApi<Meta>('/meta');
  const projectId = route.segments[0] === 'projects' && route.segments[1] ? (route.segments[1] as string) : null;
  const overview = useApi<Overview>(projectId ? `/projects/${projectId}/overview` : null, [route.path]);

  if (meta.loading) return <Loading what="PM Workbench" />;
  if (meta.error || !meta.data) {
    return <ErrorNote error={meta.error ?? 'configuration could not be loaded'} onRetry={meta.reload} />;
  }

  return (
    <MetaContext.Provider value={meta.data}>
      <div className="app">
        <aside className="sidebar">
          <div className="brand">
            <strong>PM Workbench</strong>
            <span>Evidence-backed product work</span>
          </div>
          <Nav projectId={projectId} overview={overview.data} />
          <div className="spacer" />
          <div className="small muted" style={{ padding: '0 0.5rem' }}>
            <p>
              Mode: <strong>{meta.data.mode}</strong>
              <br />
              Model: <span className="mono">{meta.data.model}</span>
              <br />
              Workflows v{meta.data.workflowVersion} · prompts v{meta.data.promptVersion}
            </p>
          </div>
        </aside>
        <main className="main">
          <ModeStrip meta={meta.data} />
          <Routes
            route={route}
            projectId={projectId}
            overview={overview.data}
            reloadOverview={overview.reload}
            overviewLoading={overview.loading}
            overviewError={overview.error}
          />
        </main>
      </div>
    </MetaContext.Provider>
  );
}

function Routes(props: {
  route: ReturnType<typeof useRoute>;
  projectId: string | null;
  overview: Overview | null;
  overviewLoading: boolean;
  overviewError: string | null;
  reloadOverview: () => void;
}): React.ReactElement {
  const { segments } = props.route;
  if (segments.length === 0) return <ProjectsPage />;
  if (segments[0] !== 'projects' || !segments[1]) {
    navigate('/');
    return <ProjectsPage />;
  }
  const projectId = segments[1];
  const section = segments[2] ?? '';

  if (props.overviewError) {
    return <ErrorNote error={props.overviewError} onRetry={props.reloadOverview} />;
  }

  switch (section) {
    case '':
      if (props.overviewLoading && !props.overview) return <Loading what="the project overview" />;
      return props.overview ? (
        <OverviewPage overview={props.overview} reload={props.reloadOverview} />
      ) : (
        <Loading what="the project overview" />
      );
    case 'evidence':
      return <EvidencePage projectId={projectId} onChanged={props.reloadOverview} />;
    case 'workflows':
      return <WorkflowsPage projectId={projectId} onChanged={props.reloadOverview} />;
    case 'findings':
      return <FindingsPage projectId={projectId} />;
    case 'deliverables':
      return segments[3] ? (
        <DeliverableDetailPage projectId={projectId} deliverableId={segments[3]} onChanged={props.reloadOverview} />
      ) : (
        <DeliverablesPage projectId={projectId} onChanged={props.reloadOverview} />
      );
    case 'decisions':
      return <DecisionsPage projectId={projectId} onChanged={props.reloadOverview} />;
    case 'runs':
      return segments[3] ? (
        <RunDetailPage projectId={projectId} runId={segments[3]} onChanged={props.reloadOverview} />
      ) : (
        <RunsPage projectId={projectId} />
      );
    default:
      return (
        <div className="empty">
          <p>That screen does not exist.</p>
          <Link to={`/projects/${projectId}`}>Back to the overview</Link>
        </div>
      );
  }
}

const root = document.getElementById('root');
if (!root) throw new Error('#root missing');
createRoot(root).render(
  <StrictMode>
    <Shell />
  </StrictMode>,
);
