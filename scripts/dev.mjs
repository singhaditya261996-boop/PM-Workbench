#!/usr/bin/env node
// Runs the API server and the Vite dev server together without extra dependencies.
import { spawn } from 'node:child_process';

const children = [];

function run(name, cmd, args) {
  const child = spawn(cmd, args, { stdio: 'inherit', env: process.env });
  child.on('exit', (code, signal) => {
    if (signal) return;
    console.log(`[dev] ${name} exited with code ${code}`);
    shutdown(code ?? 0);
  });
  children.push(child);
}

function shutdown(code) {
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

run('server', process.execPath, [
  '--import',
  'tsx',
  '--disable-warning=ExperimentalWarning',
  '--watch',
  'src/server/main.ts',
]);
run('web', 'npx', ['vite']);

console.log('[dev] API on http://localhost:5174, app on http://localhost:5173');
