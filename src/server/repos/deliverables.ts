import type { Db } from '../db';
import { bool, intBool, jsonColumn, nullableStr, num, str, toJson } from '../db';
import { newId, nowIso } from '../ids';
import type {
  Deliverable,
  DeliverableDoc,
  DeliverableType,
  DeliverableVersion,
  DeliverableVersionStatus,
  StaleDependency,
  VersionDependencyFingerprint,
} from '../../shared/domain';
import { deliverableConfig } from '../../shared/deliverables';
import { detectStaleDependencies } from '../../shared/staleness';
import { listEvidence } from './evidence';
import { listDecisions } from './decisions';

type Row = Record<string, unknown>;

const EMPTY_FINGERPRINT: VersionDependencyFingerprint = { sources: [], decisions: [] };

function mapVersion(row: Row): DeliverableVersion {
  return {
    id: str(row['id']),
    deliverableId: str(row['deliverable_id']),
    version: num(row['version']),
    doc: jsonColumn<DeliverableDoc>(row['doc_json'], {
      title: '',
      summary: '',
      sections: [],
      citedSourceIds: [],
      citedDecisionIds: [],
      limitations: [],
      openQuestions: [],
    }),
    status: str(row['status']) as DeliverableVersionStatus,
    snapshotId: nullableStr(row['snapshot_id']),
    citedSourceIds: jsonColumn<string[]>(row['cited_source_ids_json'], []),
    citedDecisionIds: jsonColumn<string[]>(row['cited_decision_ids_json'], []),
    createdBy: str(row['created_by']) === 'user_edit' ? 'user_edit' : 'agent_run',
    runId: nullableStr(row['run_id']),
    createdAt: str(row['created_at']),
    acceptedAt: nullableStr(row['accepted_at']),
    staleDependencies: jsonColumn<StaleDependency[]>(row['stale_json'], []),
    dependencies: jsonColumn<VersionDependencyFingerprint>(row['dependencies_json'], EMPTY_FINGERPRINT),
  };
}

function mapDeliverable(db: Db, row: Row): Deliverable {
  const id = str(row['id']);
  const versions = (
    db.prepare('SELECT * FROM deliverable_versions WHERE deliverable_id = ? ORDER BY version ASC').all(id) as Row[]
  ).map(mapVersion);
  return {
    id,
    projectId: str(row['project_id']),
    type: str(row['type']) as DeliverableType,
    title: str(row['title']),
    validatedTemplate: bool(row['validated_template']),
    createdAt: str(row['created_at']),
    updatedAt: str(row['updated_at']),
    versions,
  };
}

export function listDeliverables(db: Db, projectId: string): Deliverable[] {
  const rows = db
    .prepare('SELECT * FROM deliverables WHERE project_id = ? ORDER BY created_at ASC')
    .all(projectId) as Row[];
  return rows.map((row) => mapDeliverable(db, row));
}

export function getDeliverable(db: Db, id: string): Deliverable | null {
  const row = db.prepare('SELECT * FROM deliverables WHERE id = ?').get(id) as Row | undefined;
  return row ? mapDeliverable(db, row) : null;
}

export function getVersion(db: Db, versionId: string): DeliverableVersion | null {
  const row = db.prepare('SELECT * FROM deliverable_versions WHERE id = ?').get(versionId) as Row | undefined;
  return row ? mapVersion(row) : null;
}

export function ensureDeliverable(db: Db, projectId: string, type: DeliverableType): Deliverable {
  const existing = db
    .prepare('SELECT * FROM deliverables WHERE project_id = ? AND type = ?')
    .get(projectId, type) as Row | undefined;
  if (existing) return mapDeliverable(db, existing);
  const config = deliverableConfig(type);
  const id = newId('dlv');
  const at = nowIso();
  db.prepare(
    `INSERT INTO deliverables (id, project_id, type, title, validated_template, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, projectId, type, config.label, intBool(config.validated), at, at);
  const created = getDeliverable(db, id);
  if (!created) throw new Error('deliverable insert failed');
  return created;
}

export interface AddVersionInput {
  deliverableId: string;
  doc: DeliverableDoc;
  status?: DeliverableVersionStatus;
  snapshotId?: string | null;
  createdBy: 'agent_run' | 'user_edit';
  runId?: string | null;
  projectId: string;
}

/** A new agent output or user edit always adds a version; existing versions are never altered. */
export function addVersion(db: Db, input: AddVersionInput): DeliverableVersion {
  const maxRow = db
    .prepare('SELECT COALESCE(MAX(version), 0) AS v FROM deliverable_versions WHERE deliverable_id = ?')
    .get(input.deliverableId) as Row;
  const version = num(maxRow['v']) + 1;
  const id = newId('dvr');
  const at = nowIso();

  const citedSourceIds = [...new Set(input.doc.citedSourceIds)];
  const citedDecisionIds = [...new Set(input.doc.citedDecisionIds)];
  const sources = listEvidence(db, input.projectId).filter((s) => citedSourceIds.includes(s.id));
  const decisions = listDecisions(db, input.projectId).filter((d) => citedDecisionIds.includes(d.id));
  const fingerprint: VersionDependencyFingerprint = {
    sources: sources.map((s) => ({ id: s.id, title: s.title, contentHash: s.contentHash })),
    decisions: decisions.map((d) => ({ id: d.id, text: d.text, state: d.state })),
  };

  db.prepare(
    `INSERT INTO deliverable_versions (id, deliverable_id, version, doc_json, status, snapshot_id,
       cited_source_ids_json, cited_decision_ids_json, created_by, run_id, created_at, accepted_at,
       stale_json, dependencies_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '[]', ?)`,
  ).run(
    id,
    input.deliverableId,
    version,
    toJson(input.doc),
    input.status ?? 'draft',
    input.snapshotId ?? null,
    toJson(citedSourceIds),
    toJson(citedDecisionIds),
    input.createdBy,
    input.runId ?? null,
    at,
    toJson(fingerprint),
  );
  db.prepare('UPDATE deliverables SET updated_at = ? WHERE id = ?').run(at, input.deliverableId);
  const created = getVersion(db, id);
  if (!created) throw new Error('version insert failed');
  return created;
}

/** Only the user can accept a version. */
export function acceptVersion(db: Db, versionId: string): DeliverableVersion | null {
  const version = getVersion(db, versionId);
  if (!version) return null;
  const at = nowIso();
  db.prepare("UPDATE deliverable_versions SET status = 'accepted', accepted_at = ? WHERE id = ?").run(at, versionId);
  db.prepare('UPDATE deliverables SET updated_at = ? WHERE id = ?').run(at, version.deliverableId);
  return getVersion(db, versionId);
}

export function setVersionStatus(db: Db, versionId: string, status: DeliverableVersionStatus): DeliverableVersion | null {
  db.prepare('UPDATE deliverable_versions SET status = ? WHERE id = ?').run(status, versionId);
  return getVersion(db, versionId);
}

/**
 * Recompute staleness for every version in a project. A version whose cited source changed
 * or was removed, or whose cited decision changed state, is marked needs review with the
 * changed dependency named. Accepted versions keep their accepted timestamp — nothing is
 * regenerated or rewritten.
 */
export function refreshStaleness(db: Db, projectId: string): { updated: number; versions: DeliverableVersion[] } {
  const sources = listEvidence(db, projectId);
  const decisions = listDecisions(db, projectId);
  const rows = db
    .prepare(
      `SELECT v.* FROM deliverable_versions v JOIN deliverables d ON d.id = v.deliverable_id
       WHERE d.project_id = ?`,
    )
    .all(projectId) as Row[];
  let updated = 0;
  const touched: DeliverableVersion[] = [];
  for (const row of rows) {
    const version = mapVersion(row);
    const stale = detectStaleDependencies({ version, sources, decisions });
    const wasStale = version.staleDependencies.length > 0;
    const isStale = stale.length > 0;
    if (!wasStale && !isStale) continue;
    const nextStatus: DeliverableVersionStatus = isStale ? 'needs_review' : version.status;
    if (JSON.stringify(stale) === JSON.stringify(version.staleDependencies) && nextStatus === version.status) continue;
    db.prepare('UPDATE deliverable_versions SET stale_json = ?, status = ? WHERE id = ?').run(
      toJson(stale),
      nextStatus,
      version.id,
    );
    updated += 1;
    const refreshed = getVersion(db, version.id);
    if (refreshed) touched.push(refreshed);
  }
  return { updated, versions: touched };
}

export function latestVersion(deliverable: Deliverable): DeliverableVersion | null {
  return deliverable.versions.length > 0 ? (deliverable.versions[deliverable.versions.length - 1] as DeliverableVersion) : null;
}

export function deleteDeliverable(db: Db, id: string): boolean {
  return num(db.prepare('DELETE FROM deliverables WHERE id = ?').run(id).changes) > 0;
}

export interface RunVersionRef {
  deliverableId: string;
  versionId: string;
  version: number;
  title: string;
  type: DeliverableType;
  status: DeliverableVersionStatus;
}

export function listVersionsByRun(db: Db, runId: string): RunVersionRef[] {
  const rows = db
    .prepare(
      `SELECT v.id AS version_id, v.version, v.status, d.id AS deliverable_id, d.title, d.type
       FROM deliverable_versions v JOIN deliverables d ON d.id = v.deliverable_id
       WHERE v.run_id = ? ORDER BY d.created_at ASC`,
    )
    .all(runId) as Row[];
  return rows.map((row) => ({
    deliverableId: str(row['deliverable_id']),
    versionId: str(row['version_id']),
    version: num(row['version']),
    title: str(row['title']),
    type: str(row['type']) as DeliverableType,
    status: str(row['status']) as DeliverableVersionStatus,
  }));
}
