import { defineConfig } from '@playwright/test';

// End-to-end tests run against the Vite dev server, where the debug hooks in src/debug.ts exist.
export default defineConfig({
  testDir: 'e2e',
  timeout: 180_000,
  use: { baseURL: 'http://localhost:5173', viewport: { width: 1280, height: 800 } },
  webServer: { command: 'npx vite --port 5173 --strictPort', url: 'http://localhost:5173', reuseExistingServer: true },
});
