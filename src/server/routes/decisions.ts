import { Router } from 'express';
import type { AppContext } from '../context';
import { badRequest, enumValue, notFound, optionalString, param, requireString, wrap } from '../http';
import { getProject } from '../repos/projects';
import { getDecision, listDecisions, proposeDecision, transitionDecision } from '../repos/decisions';
import { refreshStaleness } from '../repos/deliverables';
import { DECISION_STATES } from '../../shared/domain';
import { allowedTransitions } from '../../shared/decisions';

export function decisionsRouter(ctx: AppContext): Router {
  const router = Router();
  const { db } = ctx;

  router.get(
    '/projects/:id/decisions',
    wrap((req, res) => {
      const project = getProject(db, param(req, 'id'));
      if (!project) throw notFound('project not found');
      const decisions = listDecisions(db, project.id).map((decision) => ({
        ...decision,
        allowedTransitions: allowedTransitions(decision.state),
      }));
      res.json({ decisions });
    }),
  );

  router.post(
    '/projects/:id/decisions',
    wrap((req, res) => {
      const project = getProject(db, param(req, 'id'));
      if (!project) throw notFound('project not found');
      const decision = proposeDecision(db, {
        projectId: project.id,
        text: requireString(req.body as unknown, 'text'),
        rationale: optionalString(req.body as unknown, 'rationale'),
        actor: 'user',
      });
      res.status(201).json({ decision });
    }),
  );

  /** Only the user transitions a decision, and only with a rationale. */
  router.post(
    '/decisions/:id/transition',
    wrap((req, res) => {
      const decision = getDecision(db, param(req, 'id'));
      if (!decision) throw notFound('decision not found');
      const body = req.body as unknown;
      const to = enumValue(body, 'to', DECISION_STATES);
      const rationale = requireString(body, 'rationale');
      const revisedText = optionalString(body, 'revisedText');
      const result = transitionDecision(db, decision.id, to, rationale, { revisedText });
      if (!result.ok) throw badRequest(result.error ?? 'transition not allowed');
      // A decision state change can make deliverable versions that cite it stale.
      const staleness = refreshStaleness(db, decision.projectId);
      res.json({
        decision: result.decision,
        revision: result.revision ?? null,
        versionsMarkedNeedsReview: staleness.versions.map((v) => ({
          versionId: v.id,
          deliverableId: v.deliverableId,
          version: v.version,
          staleDependencies: v.staleDependencies,
        })),
      });
    }),
  );

  return router;
}
