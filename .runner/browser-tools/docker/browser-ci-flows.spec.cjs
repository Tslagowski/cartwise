const { test, expect } = require('/opt/browser-tools/node_modules/@playwright/test');
const fixture = require('/workspace/head/runner.browser.fixture.cjs');
const ids = JSON.parse(process.env.RUNNER_FLOW_IDS);
for (const id of ids) {
  test(id, { annotation: { type: 'runner-flow', description: id } }, async ({ page, context }) => {
    await context.route('**/*', (route) => new URL(route.request().url()).origin === 'http://127.0.0.1:4173' ? route.continue() : route.abort('blockedbyclient'));
    if (typeof fixture.flows[id] !== 'function') throw new Error(`Implement fixture flow ${id}.`);
    await fixture.flows[id]({ page, expect, origin: `http://127.0.0.1:4173${process.env.RUNNER_PREVIEW_BASE ?? '/'}` });
  });
}
