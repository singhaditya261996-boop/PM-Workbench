import { Router } from 'express';
import type { AppContext } from '../context';
import { enumValue, notFound, optionalBool, optionalString, param, requireString, wrap } from '../http';
import {
  createAssumption,
  createProject,
  deleteAssumption,
  deleteProject,
  getProject,
  listAssumptions,
  listProjects,
  updateAssumptionStatus,
  updateProject,
} from '../repos/projects';
import { buildOverview } from '../overview';
import { ASSUMPTION_KINDS, ASSUMPTION_STATUSES, PRIORITIES, PROJECT_STAGES } from '../../shared/domain';
import { listFindingsByProject } from '../repos/runs';
import { listEvidence } from '../repos/evidence';

export function projectsRouter(ctx: AppContext): Router {
  const router = Router();
  const { db } = ctx;

  router.get('/projects', (_req, res) => {
    const projects = listProjects(db).map((project) => ({
      ...project,
      evidenceCount: listEvidence(db, project.id).length,
    }));
    res.json({ projects });
  });

  router.post(
    '/projects',
    wrap((req, res) => {
      const body = req.body as unknown;
      const project = createProject(db, {
        name: requireString(body, 'name', { max: 200 }),
        description: optionalString(body, 'description'),
        stage: enumValue(body, 'stage', PROJECT_STAGES, 'idea'),
        targetUser: optionalString(body, 'targetUser'),
        buyer: optionalString(body, 'buyer'),
        problemStatement: optionalString(body, 'problemStatement'),
        currentCapabilities: optionalString(body, 'currentCapabilities'),
        myContribution: optionalString(body, 'myContribution'),
        constraints: optionalString(body, 'constraints'),
        synthetic: optionalBool(body, 'synthetic') ?? false,
      });
      res.status(201).json({ project });
    }),
  );

  router.get(
    '/projects/:id',
    wrap((req, res) => {
      const project = getProject(db, param(req, 'id'));
      if (!project) throw notFound('project not found');
      res.json({ project });
    }),
  );

  router.patch(
    '/projects/:id',
    wrap((req, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const patch: Record<string, unknown> = {};
      for (const field of [
        'name',
        'description',
        'targetUser',
        'buyer',
        'problemStatement',
        'currentCapabilities',
        'myContribution',
        'constraints',
      ]) {
        if (typeof body[field] === 'string') patch[field] = body[field];
      }
      if (typeof body['stage'] === 'string') {
        patch['stage'] = enumValue(body, 'stage', PROJECT_STAGES);
      }
      if (typeof body['synthetic'] === 'boolean') patch['synthetic'] = body['synthetic'];
      const project = updateProject(db, param(req, 'id'), patch);
      if (!project) throw notFound('project not found');
      res.json({ project });
    }),
  );

  router.delete(
    '/projects/:id',
    wrap((req, res) => {
      if (!deleteProject(db, param(req, 'id'))) throw notFound('project not found');
      res.status(204).end();
    }),
  );

  router.get(
    '/projects/:id/overview',
    wrap((req, res) => {
      const overview = buildOverview(db, param(req, 'id'));
      if (!overview) throw notFound('project not found');
      res.json(overview);
    }),
  );

  router.get(
    '/projects/:id/findings',
    wrap((req, res) => {
      const project = getProject(db, param(req, 'id'));
      if (!project) throw notFound('project not found');
      res.json({ findings: listFindingsByProject(db, project.id) });
    }),
  );

  router.get(
    '/projects/:id/assumptions',
    wrap((req, res) => {
      const project = getProject(db, param(req, 'id'));
      if (!project) throw notFound('project not found');
      res.json({ assumptions: listAssumptions(db, project.id) });
    }),
  );

  router.post(
    '/projects/:id/assumptions',
    wrap((req, res) => {
      const project = getProject(db, param(req, 'id'));
      if (!project) throw notFound('project not found');
      const body = req.body as unknown;
      const assumption = createAssumption(db, {
        projectId: project.id,
        kind: enumValue(body, 'kind', ASSUMPTION_KINDS, 'assumption'),
        text: requireString(body, 'text'),
        priority: enumValue(body, 'priority', PRIORITIES, 'medium'),
        rationale: optionalString(body, 'rationale') || null,
      });
      res.status(201).json({ assumption });
    }),
  );

  router.patch(
    '/assumptions/:id',
    wrap((req, res) => {
      const body = req.body as unknown;
      const status = enumValue(body, 'status', ASSUMPTION_STATUSES);
      const updated = updateAssumptionStatus(db, param(req, 'id'), status, optionalString(body, 'rationale') || undefined);
      if (!updated) throw notFound('assumption not found');
      res.json({ assumption: updated });
    }),
  );

  router.delete(
    '/assumptions/:id',
    wrap((req, res) => {
      if (!deleteAssumption(db, param(req, 'id'))) throw notFound('assumption not found');
      res.status(204).end();
    }),
  );

  return router;
}
