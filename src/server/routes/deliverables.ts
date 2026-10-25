import { Router } from 'express';
import type { AppContext } from '../context';
import { badRequest, enumValue, notFound, optionalStringArray, param, wrap } from '../http';
import { getProject } from '../repos/projects';
import { listEvidence } from '../repos/evidence';
import { listDecisions } from '../repos/decisions';
import {
  acceptVersion,
  addVersion,
  getDeliverable,
  getVersion,
  listDeliverables,
  refreshStaleness,
} from '../repos/deliverables';
import { getRun, listStages } from '../repos/runs';
import type { Run } from '../../shared/domain';
import { deliverableConfig } from '../../shared/deliverables';
import { deliverableToMarkdown, slugify } from '../../shared/markdown';
import { deliverableDocSchema } from '../../shared/schemas';
import { DELIVERABLE_TYPES } from '../../shared/domain';
import { executeRunInBackground, startRun } from '../workflows/orchestrator';

export interface DeliverableRunSummary {
  id: string;
  workflow: Run['workflow'];
  mode: Run['mode'];
  outputOrigin: Run['outputOrigin'];
}

/** Lets the UI label a deliverable with the workflow and origin that produced it. */
function runSummaries(ctx: AppContext, runIds: (string | null)[]): DeliverableRunSummary[] {
  const unique = [...new Set(runIds.filter((id): id is string => typeof id === 'string'))];
  return unique
    .map((id) => getRun(ctx.db, id))
    .filter((run): run is Run => run !== null)
    .map((run) => ({ id: run.id, workflow: run.workflow, mode: run.mode, outputOrigin: run.outputOrigin }));
}

export function deliverablesRouter(ctx: AppContext): Router {
  const router = Router();
  const { db } = ctx;

  router.get(
    '/projects/:id/deliverables',
    wrap((req, res) => {
      const project = getProject(db, param(req, 'id'));
      if (!project) throw notFound('project not found');
      refreshStaleness(db, project.id);
      const deliverables = listDeliverables(db, project.id);
      res.json({ deliverables, runs: runSummaries(ctx, deliverables.flatMap((d) => d.versions.map((v) => v.runId))) });
    }),
  );

  router.get(
    '/deliverables/:id',
    wrap((req, res) => {
      const deliverable = getDeliverable(db, param(req, 'id'));
      if (!deliverable) throw notFound('deliverable not found');
      refreshStaleness(db, deliverable.projectId);
      const sources = listEvidence(db, deliverable.projectId);
      const decisions = listDecisions(db, deliverable.projectId);
      const refreshed = getDeliverable(db, deliverable.id);
      res.json({
        deliverable: refreshed,
        runs: runSummaries(ctx, (refreshed?.versions ?? []).map((v) => v.runId)),
        config: deliverableConfig(deliverable.type),
        sources: sources.map((s) => ({
          id: s.id,
          title: s.title,
          processingStatus: s.processingStatus,
          synthetic: s.synthetic,
        })),
        decisions: decisions.map((d) => ({ id: d.id, text: d.text, state: d.state })),
      });
    }),
  );

  /** A user edit never alters an existing version: it saves a new one. */
  router.post(
    '/deliverables/:id/versions',
    wrap((req, res) => {
      const deliverable = getDeliverable(db, param(req, 'id'));
      if (!deliverable) throw notFound('deliverable not found');
      const parsed = deliverableDocSchema.safeParse((req.body as { doc?: unknown })?.doc);
      if (!parsed.success) {
        throw badRequest('the edited document is not valid', parsed.error.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })));
      }
      const previous = deliverable.versions[deliverable.versions.length - 1];
      const version = addVersion(db, {
        deliverableId: deliverable.id,
        projectId: deliverable.projectId,
        doc: parsed.data,
        status: 'draft',
        snapshotId: previous?.snapshotId ?? null,
        createdBy: 'user_edit',
        runId: null,
      });
      res.status(201).json({ version, deliverable: getDeliverable(db, deliverable.id) });
    }),
  );

  /** Only the user can accept a version. */
  router.post(
    '/versions/:id/accept',
    wrap((req, res) => {
      const version = getVersion(db, param(req, 'id'));
      if (!version) throw notFound('version not found');
      if (version.staleDependencies.length > 0) {
        throw badRequest(
          'this version is marked needs review because a dependency changed. Review it and save a revision before accepting.',
          version.staleDependencies,
        );
      }
      const accepted = acceptVersion(db, version.id);
      const deliverable = accepted ? getDeliverable(db, accepted.deliverableId) : null;
      res.json({ version: accepted, deliverable });
    }),
  );

  router.get(
    '/versions/:id/export.md',
    wrap((req, res) => {
      const version = getVersion(db, param(req, 'id'));
      if (!version) throw notFound('version not found');
      const deliverable = getDeliverable(db, version.deliverableId);
      if (!deliverable) throw notFound('deliverable not found');
      const project = getProject(db, deliverable.projectId);
      if (!project) throw notFound('project not found');
      const run = version.runId ? getRun(db, version.runId) : null;
      const sources = listEvidence(db, project.id).filter((s) => version.citedSourceIds.includes(s.id));
      const decisions = listDecisions(db, project.id).filter((d) => version.citedDecisionIds.includes(d.id));
      const markdown = deliverableToMarkdown({
        project,
        deliverable,
        version,
        origin: run?.outputOrigin ?? null,
        workflow: run?.workflow ?? null,
        mode: run?.mode ?? null,
        sources,
        decisions,
      });
      res.setHeader('content-type', 'text/markdown; charset=utf-8');
      res.setHeader(
        'content-disposition',
        `attachment; filename="${slugify(project.name)}-${slugify(deliverable.title)}-v${version.version}.md"`,
      );
      res.send(markdown);
    }),
  );

  /**
   * Convenience path: draft one deliverable directly from the evidence. It creates a real
   * run so the output keeps its snapshot and origin, but it has no earlier stage drafts to
   * build on, and the UI says so. The run is started in the background and followed on the
   * run page, exactly like a run started from the Workflows screen.
   */
  router.post(
    '/projects/:id/deliverables',
    wrap((req, res) => {
      const project = getProject(db, param(req, 'id'));
      if (!project) throw notFound('project not found');
      const type = enumValue(req.body as unknown, 'type', DELIVERABLE_TYPES);
      const config = deliverableConfig(type);
      const workflow = config.workflows[0] ?? 'audit_project';
      const sourceIds = optionalStringArray(req.body as unknown, 'sourceIds') ?? listEvidence(db, project.id).map((s) => s.id);
      if (sourceIds.length === 0) throw badRequest('add evidence before drafting a deliverable');

      const run = startRun(ctx, {
        projectId: project.id,
        workflow,
        mode: workflow === 'audit_project' ? 'extract_and_audit' : 'plan_from_the_start',
        sourceIds,
        deliverableTypes: [type],
        question: `Draft the ${config.label} from the evidence alone.`,
        featureIdea: workflow === 'plan_feature' ? `Draft the ${config.label} from the evidence alone.` : '',
        intendedBehaviour: workflow === 'evaluate_ai' ? project.description : '',
      });
      // Only the inventory and the deliverable stage: no drafting stages precede it here.
      db.prepare("DELETE FROM stages WHERE run_id = ? AND stage_key NOT IN ('evidence_inventory', ?)").run(
        run.id,
        `deliverable:${type}`,
      );
      // Started in the background like every other run, so the request returns at once and
      // the run can be followed, cancelled and retried on the run page.
      executeRunInBackground(ctx, run.id);
      res.status(202).json({ run: getRun(db, run.id), stages: listStages(db, run.id) });
    }),
  );

  router.post(
    '/projects/:id/deliverables/refresh',
    wrap((req, res) => {
      const project = getProject(db, param(req, 'id'));
      if (!project) throw notFound('project not found');
      const result = refreshStaleness(db, project.id);
      res.json({ updated: result.updated, deliverables: listDeliverables(db, project.id) });
    }),
  );

  return router;
}
