import { defineConfig, devices } from '@playwright/test';

// The order journey runs against apps that are already running (locally: the dev servers; in CI: started by the
// workflow). Point it elsewhere with E2E_API / E2E_LOCAL / E2E_PARTNERS / E2E_ADMIN.
export default defineConfig({
  testDir: './tests',
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 900 },
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
