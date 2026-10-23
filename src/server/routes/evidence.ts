import { Router } from 'express';
import type { AppContext } from '../context';
import {
  badRequest,
  enumValue,
  notFound,
  optionalBool,
  optionalString,
  optionalStringArray,
  param,
  requireString,
  wrap,
} from '../http';
import {
  createEvidence,
  deleteEvidence,
  evidenceUsage,
  getEvidence,
  listEvidence,
  replaceEvidenceContent,
  updateEvidenceMetadata,
} from '../repos/evidence';
import { getProject } from '../repos/projects';
import { refreshStaleness } from '../repos/deliverables';
import { EVIDENCE_TYPES } from '../../shared/domain';

const UNSUPPORTED_EXTENSIONS: Record<string, string> = {
  pdf: 'PDF text extraction is not available in this version: no safe extraction library is bundled. Paste the relevant text instead, and the paste will be stored as its own source.',
  docx: 'Word documents are not parsed in this version. Export to Markdown or plain text, or paste the relevant text.',
  xlsx: 'Spreadsheets are not parsed in this version. Export the sheet as CSV.',
  png: 'Images are not read in this version.',
  jpg: 'Images are not read in this version.',
  jpeg: 'Images are not read in this version.',
  zip: 'Archives are not opened in this version. Add the individual files you want analysed.',
};

export function evidenceRouter(ctx: AppContext): Router {
  const router = Router();
  const { db, config } = ctx;

  router.get(
    '/projects/:id/evidence',
    wrap((req, res) => {
      const project = getProject(db, param(req, 'id'));
      if (!project) throw notFound('project not found');
      const sources = listEvidence(db, project.id).map((source) => ({
        ...source,
        usage: evidenceUsage(db, project.id, source.id),
      }));
      res.json({ sources, budget: config.budget });
    }),
  );

  router.post(
    '/projects/:id/evidence',
    wrap((req, res) => {
      const project = getProject(db, param(req, 'id'));
      if (!project) throw notFound('project not found');
      const body = req.body as unknown;
      const type = enumValue(body, 'type', EVIDENCE_TYPES, 'text');
      const title = requireString(body, 'title', { max: 300 });
      const filename = optionalString(body, 'filename');
      const extension = filename.includes('.') ? (filename.split('.').pop() ?? '').toLowerCase() : '';
      const unsupportedReason = UNSUPPORTED_EXTENSIONS[extension] ?? null;

      if (type === 'url_reference') {
        const url = requireString(body, 'url');
        if (!/^https?:\/\//iu.test(url)) throw badRequest('a URL reference must start with http:// or https://');
      }

      const content = optionalString(body, 'content');
      if (type !== 'url_reference' && !unsupportedReason && content.trim() === '') {
        throw badRequest('content is required unless the source is a URL reference');
      }

      const result = createEvidence(db, {
        projectId: project.id,
        type,
        title,
        content,
        originalPath: optionalString(body, 'originalPath') || filename || null,
        url: optionalString(body, 'url') || null,
        notes: optionalString(body, 'notes'),
        tags: optionalStringArray(body, 'tags') ?? [],
        synthetic: optionalBool(body, 'synthetic') ?? false,
        maxSourceChars: config.budget.maxSourceChars,
        unsupportedReason,
      });
      res.status(201).json({
        source: result.source,
        truncation: result.truncation,
        unsupportedReason,
      });
    }),
  );

  router.get(
    '/evidence/:id',
    wrap((req, res) => {
      const source = getEvidence(db, param(req, 'id'));
      if (!source) throw notFound('evidence source not found');
      res.json({ source, usage: evidenceUsage(db, source.projectId, source.id) });
    }),
  );

  router.patch(
    '/evidence/:id',
    wrap((req, res) => {
      const existing = getEvidence(db, param(req, 'id'));
      if (!existing) throw notFound('evidence source not found');
      const body = (req.body ?? {}) as Record<string, unknown>;
      const patch: Parameters<typeof updateEvidenceMetadata>[2] = {};
      if (typeof body['title'] === 'string') patch.title = body['title'];
      if (typeof body['notes'] === 'string') patch.notes = body['notes'];
      const tags = optionalStringArray(body, 'tags');
      if (tags) patch.tags = tags;
      const synthetic = optionalBool(body, 'synthetic');
      if (synthetic !== undefined) patch.synthetic = synthetic;
      if (typeof body['type'] === 'string') patch.type = enumValue(body, 'type', EVIDENCE_TYPES);
      if (typeof body['originalPath'] === 'string') patch.originalPath = body['originalPath'];
      const source = updateEvidenceMetadata(db, existing.id, patch);
      res.json({ source });
    }),
  );

  router.put(
    '/evidence/:id/content',
    wrap((req, res) => {
      const existing = getEvidence(db, param(req, 'id'));
      if (!existing) throw notFound('evidence source not found');
      if (existing.type === 'url_reference') {
        throw badRequest('a URL reference stores no content: nothing is ever fetched in this version');
      }
      const content = requireString(req.body as unknown, 'content', { allowEmpty: false });
      const source = replaceEvidenceContent(db, existing.id, content, config.budget.maxSourceChars);
      const staleness = refreshStaleness(db, existing.projectId);
      res.json({
        source,
        contentChanged: source?.contentHash !== existing.contentHash,
        versionsMarkedNeedsReview: staleness.versions.map((v) => ({
          versionId: v.id,
          deliverableId: v.deliverableId,
          version: v.version,
          staleDependencies: v.staleDependencies,
        })),
      });
    }),
  );

  router.delete(
    '/evidence/:id',
    wrap((req, res) => {
      const existing = getEvidence(db, param(req, 'id'));
      if (!existing) throw notFound('evidence source not found');
      deleteEvidence(db, existing.id);
      const staleness = refreshStaleness(db, existing.projectId);
      res.json({
        deleted: existing.id,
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
