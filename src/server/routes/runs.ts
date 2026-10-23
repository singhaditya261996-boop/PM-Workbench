import { Router } from 'express';
import type { AppContext } from '../context';
import { badRequest, enumValue, notFound, optionalString, optionalStringArray, param, wrap } from '../http';
import { getProject } from '../repos/projects';
import { listEvidence } from '../repos/evidence';
import {
  getRun,
  getRunMetrics,
  getSnapshot,
  listCheckResults,
  listFindingsByRun,
  listRuns,
  listStages,
  requestCancel,
  setRunStatus,
} from '../repos/runs';
import { listVersionsByRun } from '../repos/deliverables';
import { executeRunInBackground, isRunning, retryRun, startRun } from '../workflows/orchestrator';
import { DELIVERABLE_TYPES, RUN_MODES, WORKFLOWS } from '../../shared/domain';
import type { DeliverableType } from '../../shared/domain';
import { nowIso } from '../ids';

export function runsRouter(ctx: AppContext): Router {
  const router = Router();
  const { db } = ctx;

  router.get(
    '/projects/:id/runs',
    wrap((req, res) => {
      const project = getProject(db, param(req, 'id'));
      if (!project) throw notFound('project not found');
      const runs = listRuns(db, project.id).map((run) => ({
        ...run,
        stageSummary: listStages(db, run.id).map((stage) => ({
          key: stage.key,
          title: stage.title,
          status: stage.status,
          agent: stage.agent,
          origin: stage.origin,
        })),
        running: isRunning(run.id),
      }));
      res.json({ runs });
    }),
  );

  router.post(
    '/projects/:id/runs',
    wrap((req, res) => {
      const project = getProject(db, param(req, 'id'));
      if (!project) throw notFound('project not found');
      const body = req.body as unknown;
      const workflow = enumValue(body, 'workflow', WORKFLOWS);
      const mode = enumValue(body, 'mode', RUN_MODES, workflow === 'audit_project' ? 'extract_and_audit' : 'plan_from_the_start');
      const sourceIds = optionalStringArray(body, 'sourceIds') ?? listEvidence(db, project.id).map((s) => s.id);
      if (sourceIds.length === 0) {
        throw badRequest('select at least one evidence source: an agent with no evidence can support nothing');
      }
      const requestedDeliverables = optionalStringArray(body, 'deliverableTypes');
      const deliverableTypes = requestedDeliverables?.filter((t): t is DeliverableType =>
        (DELIVERABLE_TYPES as readonly string[]).includes(t),
      );

      const featureIdea = optionalString(body, 'featureIdea');
      const intendedBehaviour = optionalString(body, 'intendedBehaviour');
      if (workflow === 'plan_feature' && featureIdea.trim() === '') {
        throw badRequest('Workflow B needs a feature idea or user problem to plan');
      }
      if (workflow === 'evaluate_ai' && intendedBehaviour.trim() === '') {
        throw badRequest('Workflow C needs the intended AI behaviour: an evaluation without an intent cannot be designed');
      }

      const run = startRun(ctx, {
        projectId: project.id,
        workflow,
        mode,
        sourceIds,
        question: optionalString(body, 'question'),
        constraints: optionalString(body, 'constraints'),
        featureIdea,
        intendedBehaviour,
        ...(deliverableTypes && deliverableTypes.length > 0 ? { deliverableTypes } : {}),
      });
      executeRunInBackground(ctx, run.id);
      res.status(201).json({ run: getRun(db, run.id), stages: listStages(db, run.id) });
    }),
  );

  router.get(
    '/runs/:id',
    wrap((req, res) => {
      const run = getRun(db, param(req, 'id'));
      if (!run) throw notFound('run not found');
      res.json({
        run: { ...run, running: isRunning(run.id) },
        stages: listStages(db, run.id),
        findings: listFindingsByRun(db, run.id),
        checks: listCheckResults(db, run.id),
        snapshot: getSnapshot(db, run.snapshotId),
        metrics: getRunMetrics(db, run.id),
        deliverableVersions: listVersionsByRun(db, run.id),
      });
    }),
  );

  router.post(
    '/runs/:id/cancel',
    wrap((req, res) => {
      const run = getRun(db, param(req, 'id'));
      if (!run) throw notFound('run not found');
      if (run.status === 'completed' || run.status === 'failed' || run.status === 'cancelled') {
        throw badRequest(`this run is already ${run.status}`);
      }
      requestCancel(db, run.id);
      if (!isRunning(run.id)) {
        setRunStatus(db, run.id, 'cancelled', { endedAt: nowIso(), error: 'Cancelled before execution started.' });
      }
      res.json({ run: getRun(db, run.id), note: 'Cancellation takes effect between stages; a stage already running finishes first.' });
    }),
  );

  router.post(
    '/runs/:id/retry',
    wrap((req, res) => {
      const run = getRun(db, param(req, 'id'));
      if (!run) throw notFound('run not found');
      if (run.status === 'completed') throw badRequest('this run completed; start a new run instead');
      const retried = retryRun(ctx, run.id);
      res.json({ run: retried, stages: listStages(db, run.id) });
    }),
  );

  return router;
}
