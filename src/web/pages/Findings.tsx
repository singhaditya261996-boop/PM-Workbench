export function FindingsPage({ projectId }: { projectId: string }): React.ReactElement {
  return (
    <div className="empty">
      <p>Findings arrive in milestone M2.</p>
      <p className="small mono">{projectId}</p>
    </div>
  );
}
