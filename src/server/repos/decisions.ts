import type { Db } from '../db';
import { nullableStr, num, str } from '../db';
import { newId, nowIso } from '../ids';
import type { Decision, DecisionEvent, DecisionState } from '../../shared/domain';
import { checkTransition } from '../../shared/decisions';

type Row = Record<string, unknown>;

function mapEvent(row: Row): DecisionEvent {
  return {
    id: str(row['id']),
    decisionId: str(row['decision_id']),
    fromState: nullableStr(row['from_state']) as DecisionState | null,
    toState: str(row['to_state']) as DecisionState,
    rationale: str(row['rationale']),
    actor: str(row['actor']) === 'agent' ? 'agent' : 'user',
    createdAt: str(row['created_at']),
  };
}

function mapDecision(db: Db, row: Row): Decision {
  const id = str(row['id']);
  const history = (
    db.prepare('SELECT * FROM decision_events WHERE decision_id = ? ORDER BY created_at ASC, rowid ASC').all(id) as Row[]
  ).map(mapEvent);
  return {
    id,
    projectId: str(row['project_id']),
    text: str(row['text']),
    rationale: str(row['rationale']),
    state: str(row['state']) as DecisionState,
    version: num(row['version'], 1),
    parentId: nullableStr(row['parent_id']),
    originRunId: nullableStr(row['origin_run_id']),
    createdAt: str(row['created_at']),
    updatedAt: str(row['updated_at']),
    history,
  };
}

export function listDecisions(db: Db, projectId: string): Decision[] {
  const rows = db
    .prepare('SELECT * FROM decisions WHERE project_id = ? ORDER BY created_at DESC, rowid DESC')
    .all(projectId) as Row[];
  return rows.map((row) => mapDecision(db, row));
}

export function getDecision(db: Db, id: string): Decision | null {
  const row = db.prepare('SELECT * FROM decisions WHERE id = ?').get(id) as Row | undefined;
  return row ? mapDecision(db, row) : null;
}

export function acceptedDecisions(db: Db, projectId: string): Decision[] {
  const rows = db
    .prepare("SELECT * FROM decisions WHERE project_id = ? AND state = 'accepted' ORDER BY created_at ASC")
    .all(projectId) as Row[];
  return rows.map((row) => mapDecision(db, row));
}

export interface ProposeDecisionInput {
  projectId: string;
  text: string;
  rationale: string;
  originRunId?: string | null;
  parentId?: string | null;
  version?: number;
  actor?: 'agent' | 'user';
}

/** Agents may only ever create decisions in the proposed state. */
export function proposeDecision(db: Db, input: ProposeDecisionInput): Decision {
  const id = newId('dec');
  const at = nowIso();
  db.prepare(
    `INSERT INTO decisions (id, project_id, text, rationale, state, version, parent_id, origin_run_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'proposed', ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.projectId,
    input.text,
    input.rationale,
    input.version ?? 1,
    input.parentId ?? null,
    input.originRunId ?? null,
    at,
    at,
  );
  db.prepare(
    `INSERT INTO decision_events (id, decision_id, from_state, to_state, rationale, actor, created_at)
     VALUES (?, ?, NULL, 'proposed', ?, ?, ?)`,
  ).run(newId('devt'), id, input.rationale || 'Proposed by agent run.', input.actor ?? 'agent', at);
  const created = getDecision(db, id);
  if (!created) throw new Error('decision insert failed');
  return created;
}

/** Deduplicate proposals by text within a project so repeat runs do not pile up. */
export function proposeDecisionIfNew(db: Db, input: ProposeDecisionInput): Decision {
  const existing = db
    .prepare('SELECT * FROM decisions WHERE project_id = ? AND lower(text) = lower(?)')
    .get(input.projectId, input.text) as Row | undefined;
  if (existing) return mapDecision(db, existing);
  return proposeDecision(db, input);
}

export interface TransitionResult {
  ok: boolean;
  error?: string;
  decision?: Decision;
  /** Present when a revision created a new proposed decision. */
  revision?: Decision;
}

/**
 * Only the user transitions a decision, and only with a rationale. Every transition is
 * preserved in decision_events. `revised` supersedes the decision and creates a new
 * proposed version linked to its parent.
 */
export function transitionDecision(
  db: Db,
  id: string,
  to: DecisionState,
  rationale: string,
  options: { revisedText?: string } = {},
): TransitionResult {
  const decision = getDecision(db, id);
  if (!decision) return { ok: false, error: 'decision not found' };
  const check = checkTransition(decision.state, to, rationale);
  if (!check.ok) return { ok: false, error: check.reason ?? 'transition not allowed' };

  const at = nowIso();
  db.prepare('UPDATE decisions SET state = ?, updated_at = ? WHERE id = ?').run(to, at, id);
  db.prepare(
    `INSERT INTO decision_events (id, decision_id, from_state, to_state, rationale, actor, created_at)
     VALUES (?, ?, ?, ?, ?, 'user', ?)`,
  ).run(newId('devt'), id, decision.state, to, rationale, at);

  let revision: Decision | undefined;
  if (to === 'revised') {
    revision = proposeDecision(db, {
      projectId: decision.projectId,
      text: options.revisedText?.trim() || decision.text,
      rationale,
      parentId: decision.id,
      version: decision.version + 1,
      originRunId: decision.originRunId,
      actor: 'user',
    });
  }

  const updated = getDecision(db, id);
  return { ok: true, ...(updated ? { decision: updated } : {}), ...(revision ? { revision } : {}) };
}

export function deleteDecision(db: Db, id: string): boolean {
  return num(db.prepare('DELETE FROM decisions WHERE id = ?').run(id).changes) > 0;
}
