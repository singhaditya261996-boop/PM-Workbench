import { Router } from 'express';
import type { AppContext } from '../context';
import { appMode, PROMPT_VERSION, WORKFLOW_VERSION } from '../config';
import { CLAIM_LABEL_DEFINITIONS, CLAIM_LABELS } from '../../shared/claims';
import { AGENT_MAY, AGENT_MAY_NOT, EVIDENCE_RULES } from '../../shared/permissions';
import { DELIVERABLE_CONFIGS, DELIVERABLE_ORDER, WORKFLOW_DEFAULT_DELIVERABLES } from '../../shared/deliverables';
import {
  AGENT_LABELS,
  OUTPUT_ORIGIN_LABELS,
  PROJECT_STAGES,
  PROJECT_STAGE_LABELS,
  RUN_MODE_LABELS,
  RUN_MODES,
  WORKFLOW_LABELS,
  WORKFLOWS,
} from '../../shared/domain';
import { WORKFLOW_DEFINITIONS } from '../workflows/definitions';

export function metaRouter(ctx: AppContext): Router {
  const router = Router();

  router.get('/meta', (_req, res) => {
    res.json({
      mode: appMode(ctx.config),
      model: ctx.config.model,
      provider: appMode(ctx.config) === 'live' ? 'anthropic' : 'demo',
      workflowVersion: WORKFLOW_VERSION,
      promptVersion: PROMPT_VERSION,
      budget: ctx.config.budget,
      claimLabels: CLAIM_LABELS.map((label) => CLAIM_LABEL_DEFINITIONS[label]),
      permissions: { may: AGENT_MAY, mayNot: AGENT_MAY_NOT, evidenceRules: EVIDENCE_RULES },
      deliverables: DELIVERABLE_ORDER.map((type) => DELIVERABLE_CONFIGS[type]),
      workflowDefaultDeliverables: WORKFLOW_DEFAULT_DELIVERABLES,
      workflows: WORKFLOWS.map((id) => ({
        id,
        label: WORKFLOW_LABELS[id],
        ...WORKFLOW_DEFINITIONS[id].describe(),
      })),
      modes: RUN_MODES.map((id) => ({ id, label: RUN_MODE_LABELS[id] })),
      stages: PROJECT_STAGES.map((id) => ({ id, label: PROJECT_STAGE_LABELS[id] })),
      agentLabels: AGENT_LABELS,
      outputOriginLabels: OUTPUT_ORIGIN_LABELS,
    });
  });

  return router;
}
