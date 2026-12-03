// Browser tests for the demos: npm run test:e2e. The node tests (npm test)
// cover the engine; these cover what only a real browser can show.
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT || 4173);

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  reporter: 'list',
  // The recording of the whole demo is its own run: npm run record.
  testIgnore: 'record.spec.js',
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: { command: 'node e2e/serve.js', port: PORT, reuseExistingServer: true, env: { PORT: String(PORT) } },
});
