import type { Db } from '../db';
import { createProject, getProject } from '../repos/projects';
import { createEvidence, getEvidence } from '../repos/evidence';
import { REVIEWFLOW_PROJECT, REVIEWFLOW_PROJECT_ID, REVIEWFLOW_SOURCES } from './reviewflow';
import { DEFAULT_BUDGET } from '../../shared/budget';

export interface SeedResult {
  projectId: string;
  created: boolean;
  sourcesCreated: number;
  sourcesSkipped: number;
}

/**
 * Idempotent seed of the synthetic ReviewFlow project. Fixed ids keep fixtures, recorded
 * runs and the static portfolio export stable across machines.
 */
export function seedReviewFlow(db: Db, options: { maxSourceChars?: number } = {}): SeedResult {
  const existing = getProject(db, REVIEWFLOW_PROJECT_ID);
  let created = false;
  if (!existing) {
    createProject(db, REVIEWFLOW_PROJECT, REVIEWFLOW_PROJECT_ID);
    created = true;
  }
  let sourcesCreated = 0;
  let sourcesSkipped = 0;
  for (const source of REVIEWFLOW_SOURCES) {
    if (getEvidence(db, source.id)) {
      sourcesSkipped += 1;
      continue;
    }
    createEvidence(db, {
      id: source.id,
      projectId: REVIEWFLOW_PROJECT_ID,
      type: source.type,
      title: source.title,
      content: source.content,
      originalPath: source.originalPath,
      url: source.url,
      notes: source.notes,
      tags: source.tags,
      synthetic: true,
      maxSourceChars: options.maxSourceChars ?? DEFAULT_BUDGET.maxSourceChars,
    });
    sourcesCreated += 1;
  }
  return { projectId: REVIEWFLOW_PROJECT_ID, created, sourcesCreated, sourcesSkipped };
}

export { REVIEWFLOW_PROJECT_ID };
