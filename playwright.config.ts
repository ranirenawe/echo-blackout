import { defineConfig } from '@playwright/test';

// End-to-end tests run against Vite dev servers, where the debug hooks in client/debug.ts exist.
//  - offline: the game as it ships without a server (menus, soak test)
//  - online:  a game server with an in-memory database, and a build that knows its address
export default defineConfig({
  testDir: 'e2e',
  timeout: 180_000,
  use: { viewport: { width: 1280, height: 800 } },
  projects: [
    { name: 'offline', testIgnore: /online\.spec/, use: { baseURL: 'http://localhost:5173' } },
    { name: 'online', testMatch: /online\.spec/, use: { baseURL: 'http://localhost:5174' } },
  ],
  webServer: [
    { command: 'npx vite --port 5173 --strictPort', url: 'http://localhost:5173', reuseExistingServer: true },
    { command: 'npx vite --port 5174 --strictPort', url: 'http://localhost:5174', reuseExistingServer: true,
      env: { VITE_SERVER_URL: 'http://localhost:8787' } },
    { command: 'npm run server', url: 'http://localhost:8787/health', reuseExistingServer: true,
      env: { PORT: '8787', DATABASE_URL: 'memory://', ALLOWED_ORIGIN: 'http://localhost:5174' } },
  ],
});
