export function DeliverablesPage({ projectId }: { projectId: string; onChanged: () => void }): React.ReactElement {
  return (
    <div className="empty">
      <p>Deliverables arrive in milestone M3.</p>
      <p className="small mono">{projectId}</p>
    </div>
  );
}

export function DeliverableDetailPage({
  deliverableId,
}: {
  projectId: string;
  deliverableId: string;
  onChanged: () => void;
}): React.ReactElement {
  return (
    <div className="empty">
      <p>Deliverable editor arrives in milestone M3.</p>
      <p className="small mono">{deliverableId}</p>
    </div>
  );
}
