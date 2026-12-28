import { defineConfig } from '@playwright/test'

// End-to-end tests run against the production build (the service worker only exists there),
// in the system's Google Chrome, so no browser download is needed.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  outputDir: '../.tools/playwright/results',
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    channel: 'chrome',
    // Headless needs no window system; with WSLg's display set, Chrome tries its GPU and hangs.
    launchOptions: { env: { ...process.env, DISPLAY: '', WAYLAND_DISPLAY: '' } as Record<string, string> },
    locale: 'en-US',
    // Every test starts with an empty database, so the introduction would cover each of them; intro.e2e.ts turns it on.
    // https://localhost is the address inside the Android app.
    storageState: {
      cookies: [],
      origins: ['http://127.0.0.1:4173', 'https://localhost'].map((origin) => ({ origin, localStorage: [{ name: 'listhaven.intro', value: 'done' }] })),
    },
    viewport: { width: 1280, height: 800 },
  },
  // The timing test runs after the others, alone: parallel tests on the same CPU would be measured too.
  projects: [
    { name: 'app', testIgnore: ['performance.e2e.ts', 'update.e2e.ts'] },
    { name: 'performance', testMatch: 'performance.e2e.ts', dependencies: ['app'] },
    // Changes the served service worker, which every open page would take for an update.
    { name: 'update', testMatch: 'update.e2e.ts', dependencies: ['performance'] },
  ],
  webServer: [
    {
      // The built app served by a real backend (with its security headers) and a fresh database for every run; the sync test reads the setup code from its log and plays the OpenID Connect provider.
      command:
        'npm run build && mkdir -p ../.tools/e2e-server && rm -f ../.tools/e2e-server/db.sqlite* && cd ../backend && ' +
        'LISTHAVEN_OIDC_ISSUER=http://127.0.0.1:4174 LISTHAVEN_OIDC_CLIENT_ID=lists LISTHAVEN_OIDC_CLIENT_SECRET=test LISTHAVEN_OIDC_NAME=TestID LISTHAVEN_PUBLIC_URL=http://127.0.0.1:4173 ' +
        'LISTHAVEN_REQUIRE_LOGIN=0 LISTHAVEN_STATIC=../frontend/dist LISTHAVEN_DB=../.tools/e2e-server/db.sqlite .venv/bin/uvicorn --factory listhaven.app:create_app ' +
        '--host 127.0.0.1 --port 4173 2> ../.tools/e2e-server/server.log',
      url: 'http://127.0.0.1:4173/api/v1/health',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
