export function WorkflowsPage({ projectId }: { projectId: string; onChanged: () => void }): React.ReactElement {
  return (
    <div className="empty">
      <p>Workflow setup arrives in milestone M2.</p>
      <p className="small mono">{projectId}</p>
    </div>
  );
}
