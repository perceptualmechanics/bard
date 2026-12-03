// Records the motion demo, whole and in real time, on desktop and phone:
// npm run record. Not part of the test run; the videos are for watching.
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT || 4173);
const video = size => ({ mode: 'on', size });

export default defineConfig({
  testDir: 'e2e',
  testMatch: 'record.spec.js',
  outputDir: 'test-results/record',
  reporter: 'list',
  timeout: 180_000,
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 }, video: video({ width: 1280, height: 720 }) } },
    { name: 'phone', use: { ...devices['Pixel 7'], video: video(devices['Pixel 7'].viewport) } },
  ],
  webServer: { command: 'node e2e/serve.js', port: PORT, reuseExistingServer: true, env: { PORT: String(PORT) } },
});
