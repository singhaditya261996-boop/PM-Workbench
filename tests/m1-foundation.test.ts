import { afterEach, describe, expect, it } from 'vitest';
import { startServer, tempDbPath } from './helpers';
import type { EvidenceResponse, Meta, Overview, Project } from '../src/web/types';
import { REVIEWFLOW_PROJECT_ID } from '../src/server/seed';

const servers: (() => Promise<void>)[] = [];

afterEach(async () => {
  while (servers.length > 0) {
    const close = servers.pop();
    if (close) await close();
  }
});

describe('M1 — foundation', () => {
  it('serves configuration and starts in demo mode without an API key', async () => {
    const server = await startServer();
    servers.push(server.close);
    const meta = await server.get<Meta>('/meta');
    expect(['demo', 'live']).toContain(meta.mode);
    expect(meta.claimLabels.map((l) => l.label)).toEqual(['Observed', 'Reported', 'Inferred', 'Proposed', 'Unknown']);
    expect(meta.deliverables).toHaveLength(12);
    expect(meta.deliverables.filter((d) => d.validated)).toHaveLength(6);
    expect(meta.permissions.mayNot.join(' ')).toContain('Change a decision state');
  });

  it('seeds the synthetic ReviewFlow project with every source flagged synthetic', async () => {
    const server = await startServer();
    servers.push(server.close);
    const { sources } = await server.get<EvidenceResponse>(`/projects/${REVIEWFLOW_PROJECT_ID}/evidence`);
    expect(sources).toHaveLength(11);
    expect(sources.every((s) => s.synthetic)).toBe(true);
    const injected = sources.find((s) => s.id === 'src_rf_stakeholder_email');
    expect(injected?.instructionScan?.suspicious).toBe(true);
    const url = sources.find((s) => s.type === 'url_reference');
    expect(url?.processingStatus).toBe('unfetched');
    expect(url?.content).toBe('');
    const cases = sources.find((s) => s.id === 'src_rf_cases');
    expect(cases?.content).toContain('RF-13');
  });

  it('creates a project, adds evidence, and keeps both after a restart', async () => {
    const temp = tempDbPath();
    const first = await startServer({ dbPath: temp.path });
    const { project } = await first.post<{ project: Project }>('/projects', {
      name: 'Persistence check',
      stage: 'prototype',
      description: 'created by a test',
      problemStatement: 'does data survive a restart',
    });
    await first.post(`/projects/${project.id}/evidence`, {
      type: 'research_notes',
      title: 'Notes',
      content: 'A short note about the problem.',
    });
    await first.close();

    const second = await startServer({ dbPath: temp.path });
    servers.push(async () => {
      await second.close();
      temp.cleanup();
    });
    const reloaded = await second.get<{ project: Project }>(`/projects/${project.id}`);
    expect(reloaded.project.name).toBe('Persistence check');
    expect(reloaded.project.stage).toBe('prototype');
    const evidence = await second.get<EvidenceResponse>(`/projects/${project.id}/evidence`);
    expect(evidence.sources).toHaveLength(1);
    expect(evidence.sources[0]?.content).toContain('A short note');
    expect(evidence.sources[0]?.contentHash).toHaveLength(64);
  });

  it('discloses truncation on a source larger than the per-source cap', async () => {
    const server = await startServer();
    servers.push(server.close);
    const { project } = await server.post<{ project: Project }>('/projects', { name: 'Truncation', stage: 'idea' });
    const response = await server.post<{
      source: { processingStatus: string; content: string };
      truncation: { truncated: boolean; omittedLength: number; note: string };
    }>(`/projects/${project.id}/evidence`, {
      type: 'text',
      title: 'Very long source',
      content: 'y'.repeat(30_000),
    });
    expect(response.truncation.truncated).toBe(true);
    expect(response.source.processingStatus).toBe('truncated');
    expect(response.source.content).toHaveLength(24_000);
    expect(response.truncation.omittedLength).toBe(6_000);
    expect(response.truncation.note).toContain('omitted');
  });

  it('refuses to pretend it can read a PDF', async () => {
    const server = await startServer();
    servers.push(server.close);
    const { project } = await server.post<{ project: Project }>('/projects', { name: 'PDF', stage: 'idea' });
    const response = await server.post<{ unsupportedReason: string | null; source: { processingStatus: string } }>(
      `/projects/${project.id}/evidence`,
      { type: 'pdf_text', title: 'contract.pdf', filename: 'contract.pdf', content: '' },
    );
    expect(response.unsupportedReason).toContain('PDF text extraction is not available');
    expect(response.source.processingStatus).toBe('unsupported');
  });

  it('stores a URL as an unfetched reference and rejects a bad one', async () => {
    const server = await startServer();
    servers.push(server.close);
    const { project } = await server.post<{ project: Project }>('/projects', { name: 'URLs', stage: 'idea' });
    const ok = await server.post<{ source: { processingStatus: string; url: string } }>(
      `/projects/${project.id}/evidence`,
      { type: 'url_reference', title: 'An article', url: 'https://example.com/a' },
    );
    expect(ok.source.processingStatus).toBe('unfetched');
    await expect(
      server.post(`/projects/${project.id}/evidence`, { type: 'url_reference', title: 'Bad', url: 'not-a-url' }),
    ).rejects.toThrow(/http/iu);
  });

  it('removes evidence and reports what depended on it', async () => {
    const server = await startServer();
    servers.push(server.close);
    const { project } = await server.post<{ project: Project }>('/projects', { name: 'Removal', stage: 'idea' });
    const added = await server.post<{ source: { id: string } }>(`/projects/${project.id}/evidence`, {
      type: 'text',
      title: 'Temporary',
      content: 'Something to remove.',
    });
    const result = await server.del<{ deleted: string; versionsMarkedNeedsReview: unknown[] }>(
      `/evidence/${added.source.id}`,
    );
    expect(result.deleted).toBe(added.source.id);
    expect(result.versionsMarkedNeedsReview).toHaveLength(0);
    const after = await server.get<EvidenceResponse>(`/projects/${project.id}/evidence`);
    expect(after.sources).toHaveLength(0);
  });

  it('builds an overview that recommends a next action in code', async () => {
    const server = await startServer();
    servers.push(server.close);
    const overview = await server.get<Overview>(`/projects/${REVIEWFLOW_PROJECT_ID}/overview`);
    expect(overview.evidence.total).toBe(11);
    expect(overview.evidence.instructionFlagged).toBe(1);
    expect(overview.evidence.unfetched).toBe(1);
    expect(overview.recommendedNextAction.action).toContain('Workflow A');
    expect(overview.counts.runs).toBe(0);
  });

  it('validates project input and returns a useful error', async () => {
    const server = await startServer();
    servers.push(server.close);
    await expect(server.post('/projects', { stage: 'idea' })).rejects.toThrow(/"name" must be a string/u);
    await expect(server.post('/projects', { name: 'x', stage: 'not-a-stage' })).rejects.toThrow(/must be one of/u);
    await expect(server.get('/projects/does-not-exist')).rejects.toThrow(/project not found/u);
  });

  it('edits evidence metadata without touching the content hash', async () => {
    const server = await startServer();
    servers.push(server.close);
    const before = await server.get<{ source: { contentHash: string } }>('/evidence/src_rf_readme');
    const after = await server.patch<{ source: { title: string; notes: string; tags: string[]; contentHash: string } }>(
      '/evidence/src_rf_readme',
      { title: 'README (renamed)', notes: 'checked', tags: ['synthetic', 'reviewed'] },
    );
    expect(after.source.title).toBe('README (renamed)');
    expect(after.source.tags).toEqual(['synthetic', 'reviewed']);
    expect(after.source.contentHash).toBe(before.source.contentHash);
  });
});
