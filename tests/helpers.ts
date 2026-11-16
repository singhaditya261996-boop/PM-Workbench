import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../src/server/app';
import type { AppContext } from '../src/server/context';
import { isRunning } from '../src/server/workflows/orchestrator';
import { getRun } from '../src/server/repos/runs';

export interface TestServer {
  baseUrl: string;
  ctx: AppContext;
  dbPath: string;
  close: () => Promise<void>;
  get: <T>(path: string) => Promise<T>;
  post: <T>(path: string, body?: unknown) => Promise<T>;
  patch: <T>(path: string, body: unknown) => Promise<T>;
  put: <T>(path: string, body: unknown) => Promise<T>;
  del: <T>(path: string) => Promise<T>;
  raw: (path: string, init?: RequestInit) => Promise<Response>;
}

/** Polls a run until it reaches a terminal state, for endpoints that start one in the background. */
export async function waitForRun(server: TestServer, runId: string, timeoutMs = 5000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { run } = await server.get<{ run: { status: string } }>(`/runs/${runId}`);
    if (['completed', 'failed', 'cancelled', 'interrupted'].includes(run.status)) return run.status;
    if (Date.now() > deadline) throw new Error(`run ${runId} did not finish within ${timeoutMs}ms (status ${run.status})`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

/**
 * Waits for a background run started in this process to settle. Polls rather than sleeping
 * for a fixed time, so a slow CI runner makes the test slower instead of making it fail.
 */
export async function waitUntilSettled(ctx: AppContext, runId: string, timeoutMs = 10_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const status = getRun(ctx.db, runId)?.status ?? 'missing';
    if (!isRunning(runId) && status !== 'running' && status !== 'queued') return status;
    if (Date.now() > deadline) throw new Error(`run ${runId} did not settle within ${timeoutMs}ms (status ${status})`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

export function tempDbPath(): { dir: string; path: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'pmw-test-'));
  return {
    dir,
    path: join(dir, 'test.db'),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

export async function startServer(options: { dbPath?: string; seed?: boolean } = {}): Promise<TestServer> {
  const temp = options.dbPath ? null : tempDbPath();
  const dbPath = options.dbPath ?? (temp as { path: string }).path;
  const created = createApp({ config: { dbPath, webDist: 'dist/does-not-exist' }, seed: options.seed ?? true });
  const server: Server = await new Promise((resolve) => {
    const s = created.app.listen(0, () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const response = await fetch(`${baseUrl}/api${path}`, {
      ...init,
      headers: { ...(init?.body ? { 'content-type': 'application/json' } : {}), ...(init?.headers ?? {}) },
    });
    const text = await response.text();
    const payload = text ? JSON.parse(text) : undefined;
    if (!response.ok) {
      throw new Error(`${response.status}: ${(payload as { error?: string })?.error ?? text}`);
    }
    return payload as T;
  };

  return {
    baseUrl,
    ctx: created.ctx,
    dbPath,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      created.ctx.db.close();
      temp?.cleanup();
    },
    get: (path) => request(path),
    post: (path, body) => request(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }),
    patch: (path, body) => request(path, { method: 'PATCH', body: JSON.stringify(body) }),
    put: (path, body) => request(path, { method: 'PUT', body: JSON.stringify(body) }),
    del: (path) => request(path, { method: 'DELETE' }),
    raw: (path, init) => fetch(`${baseUrl}/api${path}`, init),
  };
}
