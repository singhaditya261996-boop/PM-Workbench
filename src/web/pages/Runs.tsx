export function RunsPage({ projectId }: { projectId: string }): React.ReactElement {
  return (
    <div className="empty">
      <p>Run history arrives in milestone M2.</p>
      <p className="small mono">{projectId}</p>
    </div>
  );
}

export function RunDetailPage({ runId }: { projectId: string; runId: string; onChanged: () => void }): React.ReactElement {
  return (
    <div className="empty">
      <p>Run detail arrives in milestone M2.</p>
      <p className="small mono">{runId}</p>
    </div>
  );
}
