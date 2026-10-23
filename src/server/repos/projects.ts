import type { Db } from '../db';
import { bool, intBool, jsonColumn, nullableStr, num, str } from '../db';
import { newId, nowIso } from '../ids';
import type { Assumption, AssumptionKind, Project, ProjectInput, ProjectStage } from '../../shared/domain';

type Row = Record<string, unknown>;

export function mapProject(row: Row): Project {
  return {
    id: str(row['id']),
    name: str(row['name']),
    description: str(row['description']),
    stage: str(row['stage']) as ProjectStage,
    targetUser: str(row['target_user']),
    buyer: str(row['buyer']),
    problemStatement: str(row['problem_statement']),
    currentCapabilities: str(row['current_capabilities']),
    myContribution: str(row['my_contribution']),
    constraints: str(row['constraints']),
    synthetic: bool(row['synthetic']),
    createdAt: str(row['created_at']),
    updatedAt: str(row['updated_at']),
  };
}

export function listProjects(db: Db): Project[] {
  return (db.prepare('SELECT * FROM projects ORDER BY synthetic ASC, created_at DESC').all() as Row[]).map(mapProject);
}

export function getProject(db: Db, id: string): Project | null {
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Row | undefined;
  return row ? mapProject(row) : null;
}

export function createProject(db: Db, input: ProjectInput, id = newId('prj')): Project {
  const at = nowIso();
  db.prepare(
    `INSERT INTO projects (id, name, description, stage, target_user, buyer, problem_statement,
      current_capabilities, my_contribution, constraints, synthetic, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.name,
    input.description,
    input.stage,
    input.targetUser,
    input.buyer,
    input.problemStatement,
    input.currentCapabilities,
    input.myContribution,
    input.constraints,
    intBool(input.synthetic),
    at,
    at,
  );
  const created = getProject(db, id);
  if (!created) throw new Error('project insert failed');
  return created;
}

export function updateProject(db: Db, id: string, patch: Partial<ProjectInput>): Project | null {
  const existing = getProject(db, id);
  if (!existing) return null;
  const merged: ProjectInput = {
    name: patch.name ?? existing.name,
    description: patch.description ?? existing.description,
    stage: patch.stage ?? existing.stage,
    targetUser: patch.targetUser ?? existing.targetUser,
    buyer: patch.buyer ?? existing.buyer,
    problemStatement: patch.problemStatement ?? existing.problemStatement,
    currentCapabilities: patch.currentCapabilities ?? existing.currentCapabilities,
    myContribution: patch.myContribution ?? existing.myContribution,
    constraints: patch.constraints ?? existing.constraints,
    synthetic: patch.synthetic ?? existing.synthetic,
  };
  db.prepare(
    `UPDATE projects SET name = ?, description = ?, stage = ?, target_user = ?, buyer = ?,
      problem_statement = ?, current_capabilities = ?, my_contribution = ?, constraints = ?,
      synthetic = ?, updated_at = ? WHERE id = ?`,
  ).run(
    merged.name,
    merged.description,
    merged.stage,
    merged.targetUser,
    merged.buyer,
    merged.problemStatement,
    merged.currentCapabilities,
    merged.myContribution,
    merged.constraints,
    intBool(merged.synthetic),
    nowIso(),
    id,
  );
  return getProject(db, id);
}

export function deleteProject(db: Db, id: string): boolean {
  const result = db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  return num(result.changes) > 0;
}

/* -------------------------------------------------------------- assumptions */

function mapAssumption(row: Row): Assumption {
  return {
    id: str(row['id']),
    projectId: str(row['project_id']),
    kind: str(row['kind']) as AssumptionKind,
    text: str(row['text']),
    priority: str(row['priority']) as Assumption['priority'],
    status: str(row['status']) as Assumption['status'],
    rationale: nullableStr(row['rationale']),
    originRunId: nullableStr(row['origin_run_id']),
    createdAt: str(row['created_at']),
    updatedAt: str(row['updated_at']),
  };
}

export function listAssumptions(db: Db, projectId: string): Assumption[] {
  const rows = db
    .prepare(
      `SELECT * FROM assumptions WHERE project_id = ?
       ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'testing' THEN 1 ELSE 2 END,
                CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
                created_at DESC`,
    )
    .all(projectId) as Row[];
  return rows.map(mapAssumption);
}

export interface AssumptionInput {
  projectId: string;
  kind: AssumptionKind;
  text: string;
  priority: Assumption['priority'];
  rationale?: string | null;
  originRunId?: string | null;
  status?: Assumption['status'];
}

export function createAssumption(db: Db, input: AssumptionInput): Assumption {
  const id = newId('asm');
  const at = nowIso();
  db.prepare(
    `INSERT INTO assumptions (id, project_id, kind, text, priority, status, rationale, origin_run_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.projectId,
    input.kind,
    input.text,
    input.priority,
    input.status ?? 'open',
    input.rationale ?? null,
    input.originRunId ?? null,
    at,
    at,
  );
  const row = db.prepare('SELECT * FROM assumptions WHERE id = ?').get(id) as Row;
  return mapAssumption(row);
}

export function updateAssumptionStatus(
  db: Db,
  id: string,
  status: Assumption['status'],
  rationale?: string,
): Assumption | null {
  const row = db.prepare('SELECT * FROM assumptions WHERE id = ?').get(id) as Row | undefined;
  if (!row) return null;
  db.prepare('UPDATE assumptions SET status = ?, rationale = COALESCE(?, rationale), updated_at = ? WHERE id = ?').run(
    status,
    rationale ?? null,
    nowIso(),
    id,
  );
  const updated = db.prepare('SELECT * FROM assumptions WHERE id = ?').get(id) as Row;
  return mapAssumption(updated);
}

export function deleteAssumption(db: Db, id: string): boolean {
  return num(db.prepare('DELETE FROM assumptions WHERE id = ?').run(id).changes) > 0;
}

/** Deduplicate by text so repeated runs do not multiply the same assumption. */
export function upsertAssumption(db: Db, input: AssumptionInput): Assumption {
  const existing = db
    .prepare('SELECT * FROM assumptions WHERE project_id = ? AND kind = ? AND lower(text) = lower(?)')
    .get(input.projectId, input.kind, input.text) as Row | undefined;
  if (existing) return mapAssumption(existing);
  return createAssumption(db, input);
}

export { jsonColumn };
