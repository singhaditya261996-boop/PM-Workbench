/**
 * Builds the full demo state in a database from nothing: seed, run every workflow, accept a
 * decision, edit and accept a deliverable, then change an evidence source so a deliverable
 * goes stale. This is what the static portfolio export reads.
 *
 * Usage: PMW_DB_PATH=data/demo.db npm run demo:prepare
 */
import { rmSync } from 'node:fs';
import { loadConfig } from '../src/server/config';
import { openDb } from '../src/server/db';
import { seedReviewFlow, REVIEWFLOW_PROJECT_ID } from '../src/server/seed';
import { listEvidence, replaceEvidenceContent } from '../src/server/repos/evidence';
import { executeRun, startRun } from '../src/server/workflows/orchestrator';
import { listDecisions, transitionDecision } from '../src/server/repos/decisions';
import { acceptVersion, addVersion, listDeliverables, refreshStaleness } from '../src/server/repos/deliverables';
import { getRun } from '../src/server/repos/runs';
import { DEMO_SCENARIOS } from '../src/shared/demo';
import type { WorkflowId } from '../src/shared/domain';
import type { AppContext } from '../src/server/context';

const fresh = process.argv.includes('--fresh');

async function main(): Promise<void> {
  const config = loadConfig();
  if (fresh) {
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        rmSync(`${config.dbPath}${suffix}`);
      } catch {
        /* nothing to remove */
      }
    }
  }
  const db = openDb(config.dbPath);
  const ctx: AppContext = { db, config };
  seedReviewFlow(db, { maxSourceChars: config.budget.maxSourceChars });
  const sourceIds = listEvidence(db, REVIEWFLOW_PROJECT_ID).map((s) => s.id);

  for (const workflow of ['audit_project', 'evaluate_ai', 'plan_feature'] as WorkflowId[]) {
    const scenario = DEMO_SCENARIOS[workflow];
    const run = startRun(ctx, {
      projectId: REVIEWFLOW_PROJECT_ID,
      workflow,
      mode: workflow === 'plan_feature' ? 'plan_from_the_start' : 'extract_and_audit',
      sourceIds,
      question: scenario.question,
      constraints: scenario.constraints,
      featureIdea: scenario.featureIdea,
      intendedBehaviour: scenario.intendedBehaviour,
    });
    await executeRun(ctx, run.id);
    console.log(`[demo] ${workflow}: ${getRun(db, run.id)?.status}`);
  }

  // A human decision with history: accept one, defer another, revise a third.
  const decisions = listDecisions(db, REVIEWFLOW_PROJECT_ID);
  const quotation = decisions.find((d) => d.text.startsWith('Make quotation verification'));
  if (quotation) {
    transitionDecision(
      db,
      quotation.id,
      'accepted',
      'Agreed at the product review on 2026-10-20: a reviewer cannot use a note whose quotations might be invented, so this becomes the release gate before any pilot.',
    );
    console.log('[demo] accepted the quotation-verification decision');
  }
  const sixty = decisions.find((d) => d.text.startsWith('Remove the 60%'));
  if (sixty) {
    transitionDecision(
      db,
      sixty.id,
      'accepted',
      'Nothing in the evidence measures review time. The figure is withdrawn from the pack until a before-and-after measurement exists.',
    );
  }
  const batch = decisions.find((d) => d.text.startsWith('Keep batch review out of scope'));
  if (batch) {
    transitionDecision(
      db,
      batch.id,
      'deferred',
      'Deferred until engineering has looked at the ingest work. The DR-14 correction is being handled separately by the project owner.',
    );
  }

  // A versioned deliverable: edit the agent draft, then accept the edited version.
  const brief = listDeliverables(db, REVIEWFLOW_PROJECT_ID).find((d) => d.type === 'problem_discovery_brief');
  const first = brief?.versions[0];
  if (brief && first) {
    const doc = structuredClone(first.doc);
    doc.summary = `${doc.summary}\n\nProduct manager's note: the batch-upload claim in the first draft failed the excerpt check and has been removed from this version. The buyer question is the one that decides whether this project continues.`;
    doc.sections = doc.sections.filter((section) => !section.body.includes('batch upload of up to 50'));
    doc.openQuestions = [...doc.openQuestions, 'Who owns the decision to continue funding this project?'];
    const edited = addVersion(db, {
      deliverableId: brief.id,
      projectId: REVIEWFLOW_PROJECT_ID,
      doc,
      status: 'draft',
      snapshotId: first.snapshotId,
      createdBy: 'user_edit',
      runId: null,
    });
    acceptVersion(db, edited.id);
    console.log(`[demo] edited and accepted ${brief.title} v${edited.version}`);
  }

  // An evidence change after acceptance, so the accepted version is marked needs review.
  const readme = listEvidence(db, REVIEWFLOW_PROJECT_ID).find((s) => s.id === 'src_rf_readme');
  if (readme) {
    replaceEvidenceContent(
      db,
      readme.id,
      `${readme.content}\n## Update (synthetic, added after the audit)\n\nQuotation verification is now in progress. Batch processing remains unimplemented and the upload endpoint still accepts one document per request.\n`,
      config.budget.maxSourceChars,
    );
    const stale = refreshStaleness(db, REVIEWFLOW_PROJECT_ID);
    console.log(`[demo] README changed: ${stale.updated} deliverable version(s) marked needs review`);
  }

  console.log(`[demo] done. Database: ${config.dbPath}`);
}

void main();
