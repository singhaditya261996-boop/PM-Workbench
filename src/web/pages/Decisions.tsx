export function DecisionsPage({ projectId }: { projectId: string; onChanged: () => void }): React.ReactElement {
  return (
    <div className="empty">
      <p>Decision review arrives in milestone M3.</p>
      <p className="small mono">{projectId}</p>
    </div>
  );
}
