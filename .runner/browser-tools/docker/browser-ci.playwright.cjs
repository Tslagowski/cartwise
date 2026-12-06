const { defineConfig, devices } = require('/opt/browser-tools/node_modules/@playwright/test');
module.exports = defineConfig({
  testDir: '/opt/browser-tools',
  testMatch: 'ci-flows.spec.cjs',
  outputDir: '/output/test-results',
  reporter: [['json']],
  workers: 1,
  retries: 0,
  timeout: 30_000,
  globalTimeout: 5 * 60_000,
  use: { baseURL: `http://127.0.0.1:4173${process.env.RUNNER_PREVIEW_BASE ?? '/'}`, serviceWorkers: 'block' },
  projects: [{ name: 'webkit-phone', metadata: { runnerBrowser: 'webkit' }, use: { ...devices['iPhone 14 Pro Max'], browserName: 'webkit', defaultBrowserType: 'webkit' } }],
  webServer: {
    command: 'node /opt/browser-tools/ci-server.cjs',
    port: 4173,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
