import type { Db } from '../db';
import { bool, intBool, jsonColumn, nullableStr, num, str, toJson } from '../db';
import { contentHash, newId, nowIso } from '../ids';
import type { EvidenceSource, EvidenceType, ProcessingStatus } from '../../shared/domain';
import type { TruncationRecord } from '../../shared/budget';
import { applySourceCap, DEFAULT_BUDGET } from '../../shared/budget';
import { scanForInstructions } from '../../shared/injection';

type Row = Record<string, unknown>;

export function mapEvidence(row: Row): EvidenceSource {
  return {
    id: str(row['id']),
    projectId: str(row['project_id']),
    type: str(row['type']) as EvidenceType,
    title: str(row['title']),
    originalPath: nullableStr(row['original_path']),
    url: nullableStr(row['url']),
    content: str(row['content']),
    contentHash: str(row['content_hash']),
    addedAt: str(row['added_at']),
    processingStatus: str(row['processing_status']) as ProcessingStatus,
    truncation: jsonColumn<TruncationRecord | null>(row['truncation_json'], null),
    synthetic: bool(row['synthetic']),
    notes: str(row['notes']),
    tags: jsonColumn<string[]>(row['tags_json'], []),
    instructionScan: jsonColumn<EvidenceSource['instructionScan']>(row['instruction_scan_json'], null),
  };
}

export function listEvidence(db: Db, projectId: string): EvidenceSource[] {
  return (
    db.prepare('SELECT * FROM evidence_sources WHERE project_id = ? ORDER BY added_at ASC').all(projectId) as Row[]
  ).map(mapEvidence);
}

export function getEvidence(db: Db, id: string): EvidenceSource | null {
  const row = db.prepare('SELECT * FROM evidence_sources WHERE id = ?').get(id) as Row | undefined;
  return row ? mapEvidence(row) : null;
}

export function getEvidenceMany(db: Db, ids: string[]): EvidenceSource[] {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => '?').join(',');
  return (
    db.prepare(`SELECT * FROM evidence_sources WHERE id IN (${placeholders})`).all(...ids) as Row[]
  ).map(mapEvidence);
}

export interface EvidenceInput {
  projectId: string;
  type: EvidenceType;
  title: string;
  content: string;
  originalPath?: string | null;
  url?: string | null;
  synthetic?: boolean;
  notes?: string;
  tags?: string[];
  id?: string;
  maxSourceChars?: number;
  /** Set for formats we cannot extract (for example PDF when no safe library is available). */
  unsupportedReason?: string | null;
}

export interface EvidenceCreateResult {
  source: EvidenceSource;
  truncation: TruncationRecord;
}

export function createEvidence(db: Db, input: EvidenceInput): EvidenceCreateResult {
  const id = input.id ?? newId('src');
  const at = nowIso();
  const cap = input.maxSourceChars ?? DEFAULT_BUDGET.maxSourceChars;

  let status: ProcessingStatus = 'processed';
  let storedContent = input.content ?? '';
  let truncation: TruncationRecord = {
    truncated: false,
    originalLength: storedContent.length,
    includedLength: storedContent.length,
    omittedLength: 0,
    note: null,
  };

  if (input.type === 'url_reference') {
    status = 'unfetched';
    storedContent = '';
    truncation = { truncated: false, originalLength: 0, includedLength: 0, omittedLength: 0, note: null };
  } else if (input.unsupportedReason) {
    status = 'unsupported';
    storedContent = '';
    truncation = { truncated: false, originalLength: 0, includedLength: 0, omittedLength: 0, note: input.unsupportedReason };
  } else {
    const capped = applySourceCap(storedContent, cap);
    storedContent = capped.text;
    truncation = capped.record;
    if (capped.record.truncated) status = 'truncated';
  }

  const scan = storedContent ? scanForInstructions(storedContent) : null;

  db.prepare(
    `INSERT INTO evidence_sources (id, project_id, type, title, original_path, url, content, content_hash,
       added_at, processing_status, truncation_json, synthetic, notes, tags_json, instruction_scan_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.projectId,
    input.type,
    input.title,
    input.originalPath ?? null,
    input.url ?? null,
    storedContent,
    contentHash(storedContent),
    at,
    status,
    toJson(truncation),
    intBool(input.synthetic ?? false),
    input.notes ?? '',
    toJson(input.tags ?? []),
    scan ? toJson(scan) : null,
  );

  const source = getEvidence(db, id);
  if (!source) throw new Error('evidence insert failed');
  return { source, truncation };
}

export interface EvidenceMetadataPatch {
  title?: string;
  notes?: string;
  tags?: string[];
  synthetic?: boolean;
  type?: EvidenceType;
  originalPath?: string | null;
}

export function updateEvidenceMetadata(db: Db, id: string, patch: EvidenceMetadataPatch): EvidenceSource | null {
  const existing = getEvidence(db, id);
  if (!existing) return null;
  db.prepare(
    `UPDATE evidence_sources SET title = ?, notes = ?, tags_json = ?, synthetic = ?, type = ?, original_path = ?
     WHERE id = ?`,
  ).run(
    patch.title ?? existing.title,
    patch.notes ?? existing.notes,
    toJson(patch.tags ?? existing.tags),
    intBool(patch.synthetic ?? existing.synthetic),
    patch.type ?? existing.type,
    patch.originalPath === undefined ? existing.originalPath : patch.originalPath,
    id,
  );
  return getEvidence(db, id);
}

/**
 * Replacing content changes the content hash, which is what makes deliverable versions
 * citing this source go stale.
 */
export function replaceEvidenceContent(
  db: Db,
  id: string,
  content: string,
  maxSourceChars = DEFAULT_BUDGET.maxSourceChars,
): EvidenceSource | null {
  const existing = getEvidence(db, id);
  if (!existing) return null;
  const capped = applySourceCap(content, maxSourceChars);
  const scan = scanForInstructions(capped.text);
  db.prepare(
    `UPDATE evidence_sources SET content = ?, content_hash = ?, processing_status = ?, truncation_json = ?,
       instruction_scan_json = ? WHERE id = ?`,
  ).run(
    capped.text,
    contentHash(capped.text),
    capped.record.truncated ? 'truncated' : 'processed',
    toJson(capped.record),
    toJson(scan),
    id,
  );
  return getEvidence(db, id);
}

export function deleteEvidence(db: Db, id: string): boolean {
  return num(db.prepare('DELETE FROM evidence_sources WHERE id = ?').run(id).changes) > 0;
}

/** Which findings and deliverable versions depend on a source. */
export interface EvidenceUsage {
  findingIds: string[];
  findingCount: number;
  deliverableVersions: { deliverableId: string; versionId: string; version: number; title: string; status: string }[];
  runIds: string[];
}

export function evidenceUsage(db: Db, projectId: string, sourceId: string): EvidenceUsage {
  const findings = db
    .prepare('SELECT id, run_id, source_ids_json FROM findings WHERE project_id = ?')
    .all(projectId) as Row[];
  const matching = findings.filter((row) => jsonColumn<string[]>(row['source_ids_json'], []).includes(sourceId));
  const versions = db
    .prepare(
      `SELECT v.id AS version_id, v.version, v.status, v.cited_source_ids_json, d.id AS deliverable_id, d.title
       FROM deliverable_versions v JOIN deliverables d ON d.id = v.deliverable_id
       WHERE d.project_id = ?`,
    )
    .all(projectId) as Row[];
  const matchingVersions = versions
    .filter((row) => jsonColumn<string[]>(row['cited_source_ids_json'], []).includes(sourceId))
    .map((row) => ({
      deliverableId: str(row['deliverable_id']),
      versionId: str(row['version_id']),
      version: num(row['version']),
      title: str(row['title']),
      status: str(row['status']),
    }));
  const runIds = [...new Set(matching.map((row) => str(row['run_id'])))];
  return {
    findingIds: matching.map((row) => str(row['id'])),
    findingCount: matching.length,
    deliverableVersions: matchingVersions,
    runIds,
  };
}
