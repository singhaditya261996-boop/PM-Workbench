/** Starts the app for the Playwright journey with a throwaway database. */
import { rmSync } from 'node:fs';
import { createApp } from '../src/server/app';

const dbPath = process.env['PMW_DB_PATH'] ?? '.playwright/e2e.db';
for (const suffix of ['', '-wal', '-shm']) {
  try {
    rmSync(`${dbPath}${suffix}`);
  } catch {
    /* nothing to remove */
  }
}

const { app, ctx } = createApp({ config: { dbPath } });
app.listen(ctx.config.port, () => {
  console.log(`[e2e] listening on http://127.0.0.1:${ctx.config.port} using ${dbPath}`);
});
