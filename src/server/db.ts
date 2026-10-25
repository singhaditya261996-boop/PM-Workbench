import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type Db = DatabaseSync;

/**
 * Numbered, append-only migrations. Each entry runs once and is recorded in
 * schema_migrations, so an existing database upgrades in place.
 */
const MIGRATIONS: { id: number; name: string; sql: string }[] = [
  {
    id: 1,
    name: 'initial_schema',
    sql: `
    CREATE TABLE projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      stage TEXT NOT NULL,
      target_user TEXT NOT NULL DEFAULT '',
      buyer TEXT NOT NULL DEFAULT '',
      problem_statement TEXT NOT NULL DEFAULT '',
      current_capabilities TEXT NOT NULL DEFAULT '',
      my_contribution TEXT NOT NULL DEFAULT '',
      constraints TEXT NOT NULL DEFAULT '',
      synthetic INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE evidence_sources (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      original_path TEXT,
      url TEXT,
      content TEXT NOT NULL DEFAULT '',
      content_hash TEXT NOT NULL,
      added_at TEXT NOT NULL,
      processing_status TEXT NOT NULL,
      truncation_json TEXT,
      synthetic INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      instruction_scan_json TEXT
    );
    CREATE INDEX idx_evidence_project ON evidence_sources(project_id);

    CREATE TABLE snapshots (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      project_fields_json TEXT NOT NULL,
      source_refs_json TEXT NOT NULL,
      accepted_decision_ids_json TEXT NOT NULL
    );
    CREATE INDEX idx_snapshots_project ON snapshots(project_id);

    CREATE TABLE runs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      workflow TEXT NOT NULL,
      mode TEXT NOT NULL,
      snapshot_id TEXT NOT NULL REFERENCES snapshots(id),
      workflow_version TEXT NOT NULL,
      prompt_version TEXT NOT NULL,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      output_origin TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      started_at TEXT,
      ended_at TEXT,
      error TEXT,
      usage_json TEXT,
      inputs_json TEXT NOT NULL,
      budget_notes_json TEXT NOT NULL DEFAULT '[]',
      cancel_requested INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX idx_runs_project ON runs(project_id, created_at DESC);

    CREATE TABLE stages (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
      agent TEXT NOT NULL,
      stage_key TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT,
      ended_at TEXT,
      attempts_json TEXT NOT NULL DEFAULT '[]',
      error TEXT,
      output_json TEXT,
      order_index INTEGER NOT NULL,
      parallel_group INTEGER NOT NULL DEFAULT 0,
      origin TEXT,
      usage_json TEXT
    );
    CREATE INDEX idx_stages_run ON stages(run_id, order_index);

    CREATE TABLE findings (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      stage_key TEXT NOT NULL,
      agent TEXT NOT NULL,
      claim TEXT NOT NULL,
      label TEXT NOT NULL,
      source_id TEXT,
      source_ids_json TEXT NOT NULL DEFAULT '[]',
      excerpt TEXT,
      excerpt_verification TEXT NOT NULL,
      excerpt_verification_note TEXT,
      reasoning TEXT,
      limitations TEXT,
      recommendation TEXT,
      flags_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );
    CREATE INDEX idx_findings_project ON findings(project_id, created_at DESC);
    CREATE INDEX idx_findings_run ON findings(run_id);

    CREATE TABLE assumptions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      text TEXT NOT NULL,
      priority TEXT NOT NULL,
      status TEXT NOT NULL,
      rationale TEXT,
      origin_run_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX idx_assumptions_project ON assumptions(project_id);

    CREATE TABLE decisions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      rationale TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      parent_id TEXT,
      origin_run_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX idx_decisions_project ON decisions(project_id, created_at DESC);

    CREATE TABLE decision_events (
      id TEXT PRIMARY KEY,
      decision_id TEXT NOT NULL REFERENCES decisions(id) ON DELETE CASCADE,
      from_state TEXT,
      to_state TEXT NOT NULL,
      rationale TEXT NOT NULL,
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX idx_decision_events ON decision_events(decision_id, created_at);

    CREATE TABLE deliverables (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      validated_template INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX idx_deliverables_project ON deliverables(project_id);

    CREATE TABLE deliverable_versions (
      id TEXT PRIMARY KEY,
      deliverable_id TEXT NOT NULL REFERENCES deliverables(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      doc_json TEXT NOT NULL,
      status TEXT NOT NULL,
      snapshot_id TEXT,
      cited_source_ids_json TEXT NOT NULL DEFAULT '[]',
      cited_decision_ids_json TEXT NOT NULL DEFAULT '[]',
      created_by TEXT NOT NULL,
      run_id TEXT,
      created_at TEXT NOT NULL,
      accepted_at TEXT,
      stale_json TEXT NOT NULL DEFAULT '[]',
      dependencies_json TEXT NOT NULL DEFAULT '{"sources":[],"decisions":[]}'
    );
    CREATE UNIQUE INDEX idx_version_unique ON deliverable_versions(deliverable_id, version);

    CREATE TABLE check_results (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      status TEXT NOT NULL,
      checked INTEGER NOT NULL DEFAULT 0,
      issues_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );
    CREATE INDEX idx_checks_run ON check_results(run_id);

    CREATE TABLE run_metrics (
      run_id TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE,
      metrics_json TEXT NOT NULL,
      cases_json TEXT NOT NULL,
      problems_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );
    `,
  },
  {
    id: 2,
    name: 'check_result_phase',
    sql: `
    ALTER TABLE check_results ADD COLUMN phase TEXT NOT NULL DEFAULT 'pre_review';
    `,
  },
];

export function openDb(dbPath: string): Db {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}

export function migrate(db: Db): void {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  );`);
  const applied = new Set(
    (db.prepare('SELECT id FROM schema_migrations').all() as { id: number }[]).map((row) => row.id),
  );
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;
    db.exec('BEGIN');
    try {
      db.exec(migration.sql);
      db.prepare('INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)').run(
        migration.id,
        migration.name,
        new Date().toISOString(),
      );
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw new Error(`Migration ${migration.id} (${migration.name}) failed: ${(error as Error).message}`);
    }
  }
}

/* --------------------------------------------------------------- row helpers */

export function jsonColumn<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string' || value === '') return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function toJson(value: unknown): string {
  return JSON.stringify(value ?? null);
}

export function bool(value: unknown): boolean {
  return value === 1 || value === true || value === '1';
}

export function intBool(value: boolean): number {
  return value ? 1 : 0;
}

export function str(value: unknown): string {
  return typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
}

export function nullableStr(value: unknown): string | null {
  return typeof value === 'string' ? value : value === null || value === undefined ? null : String(value);
}

export function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' ? value : Number.isFinite(Number(value)) ? Number(value) : fallback;
}
