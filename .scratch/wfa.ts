import { createApp } from '/Users/aditya/PM-Workbench/src/server/app';
import { executeRun, startRun } from '/Users/aditya/PM-Workbench/src/server/workflows/orchestrator';
import { listCheckResults, listFindingsByRun, listStages, getRun, getRunMetrics } from '/Users/aditya/PM-Workbench/src/server/repos/runs';
import { listEvidence } from '/Users/aditya/PM-Workbench/src/server/repos/evidence';
import { listDecisions } from '/Users/aditya/PM-Workbench/src/server/repos/decisions';
import { listDeliverables } from '/Users/aditya/PM-Workbench/src/server/repos/deliverables';
import { listAssumptions } from '/Users/aditya/PM-Workbench/src/server/repos/projects';

async function main() {
const { ctx } = createApp({ config: { dbPath: '/tmp/pmw-wf.db', webDist: 'none' } });
const projectId = 'prj_reviewflow_demo';
const run = startRun(ctx, {
  projectId,
  workflow: 'audit_project',
  mode: 'extract_and_audit',
  sourceIds: listEvidence(ctx.db, projectId).map((s) => s.id),
  question: 'Is ReviewFlow ready for an external pilot?',
});
await executeRun(ctx, run.id);
const final = getRun(ctx.db, run.id);
console.log('run status:', final?.status, '| origin:', final?.outputOrigin, '| error:', final?.error);
for (const s of listStages(ctx.db, run.id)) {
  console.log(`  ${s.status.padEnd(10)} ${s.key.padEnd(42)} attempts=${s.attempts.length} origin=${s.origin ?? '-'}`);
}
const findings = listFindingsByRun(ctx.db, run.id);
console.log('findings:', findings.length);
console.log('  verified:', findings.filter(f=>f.excerptVerification==='verified').length,
            'not_verified:', findings.filter(f=>f.excerptVerification==='not_verified').length);
console.log('  flags:', JSON.stringify(findings.flatMap(f=>f.flags).reduce((a,f)=>{a[f]=(a[f]??0)+1;return a;}, {} as Record<string,number>)));
for (const c of listCheckResults(ctx.db, run.id)) console.log(`  check ${c.name.padEnd(28)} ${c.status} (${c.checked}) issues=${c.issues.length}`);
console.log('decisions:', listDecisions(ctx.db, projectId).map(d=>`${d.state}: ${d.text.slice(0,60)}`));
console.log('assumptions:', listAssumptions(ctx.db, projectId).length);
console.log('deliverables:', listDeliverables(ctx.db, projectId).map(d=>`${d.type} v${d.versions.length} (${d.versions[0]?.status})`));
console.log('metrics passRate:', getRunMetrics(ctx.db, run.id)?.metrics.passRate);

}
main();
