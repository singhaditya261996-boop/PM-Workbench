import express from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AppConfig } from './config';
import { loadConfig } from './config';
import type { Db } from './db';
import { openDb } from './db';
import type { AppContext } from './context';
import { errorHandler } from './http';
import { metaRouter } from './routes/meta';
import { projectsRouter } from './routes/projects';
import { evidenceRouter } from './routes/evidence';
import { runsRouter } from './routes/runs';
import { decisionsRouter } from './routes/decisions';
import { deliverablesRouter } from './routes/deliverables';
import { markInterruptedRuns } from './repos/runs';
import { seedReviewFlow } from './seed';

export interface CreatedApp {
  app: express.Express;
  ctx: AppContext;
  interruptedRuns: number;
}

export function createApp(options: { config?: Partial<AppConfig>; db?: Db; seed?: boolean } = {}): CreatedApp {
  const config = loadConfig(options.config ?? {});
  const db = options.db ?? openDb(config.dbPath);
  const ctx: AppContext = { db, config };

  // Startup recovery: nothing can be left claiming to be in progress.
  const interruptedRuns = markInterruptedRuns(db);
  if (options.seed !== false) seedReviewFlow(db, { maxSourceChars: config.budget.maxSourceChars });

  const app = express();
  app.use(express.json({ limit: '12mb' }));

  const api = express.Router();
  api.use(metaRouter(ctx));
  api.use(projectsRouter(ctx));
  api.use(evidenceRouter(ctx));
  api.use(runsRouter(ctx));
  api.use(decisionsRouter(ctx));
  api.use(deliverablesRouter(ctx));
  app.use('/api', api);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'unknown API route' });
  });

  const webDist = resolve(config.webDist);
  if (existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get('*splat', (_req, res) => {
      res.sendFile(resolve(webDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return { app, ctx, interruptedRuns };
}
