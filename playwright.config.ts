import { defineConfig, devices } from '@playwright/test';

/**
 * The primary journey runs against the built application and its own database, so it never
 * touches a working database. The server runs in demo mode: no API key is passed through.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: process.env['CI'] ? 'list' : [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5175',
    ...devices['Desktop Chrome'],
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build && npm run e2e:server',
    url: 'http://127.0.0.1:5175/api/meta',
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PORT: '5175',
      PMW_DB_PATH: '.playwright/e2e.db',
      ANTHROPIC_API_KEY: '',
    },
  },
});
