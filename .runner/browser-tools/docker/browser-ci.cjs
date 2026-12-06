// Trusted image tool. Project programs run as uid 1000 without secrets; capture requires --network none.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { lstat, mkdir, readFile, readdir, realpath, writeFile, copyFile } = require('node:fs/promises');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

const TOOL_ROOT = '/opt/browser-tools';
const ORIGIN = 'http://127.0.0.1:4173';
const sha256 = (v) => createHash('sha256').update(v).digest('hex');

/** A skipped, flaky, expected-to-fail or duplicate test must never establish a passing core flow. */
function webKitResults(report, ids) {
  assert(report && Array.isArray(report.suites) && Array.isArray(report.config?.projects), 'Missing Playwright JSON report.');
  assert(!report.errors?.length && !report.stats?.unexpected && !report.stats?.flaky, 'Playwright reported failures or flaky tests.');
  const projects = new Map(report.config.projects.map((p) => [p.id, p]));
  const found = new Map();
  function visit(suite) {
    for (const spec of suite.specs ?? []) for (const test of spec.tests ?? []) {
      const project = projects.get(test.projectId);
      if (project?.name !== 'webkit-phone' || project.metadata?.runnerBrowser !== 'webkit') continue;
      const annotations = [...(test.annotations ?? []), ...(test.results?.at(-1)?.annotations ?? [])];
      const flowIds = [...new Set(annotations.filter((a) => a.type === 'runner-flow').map((a) => a.description))];
      for (const id of flowIds.filter((id) => ids.includes(id))) {
        assert(!found.has(id), `Duplicate WebKit flow: ${id}`);
        const pass = spec.ok === true && test.expectedStatus === 'passed' && test.status === 'expected'
          && test.results?.length === 1 && test.results[0].status === 'passed';
        found.set(id, { id, browser: 'webkit', device: 'phone', status: pass ? 'pass' : 'fail' });
      }
    }
    for (const child of suite.suites ?? []) visit(child);
  }
  for (const suite of report.suites) visit(suite);
  for (const id of ids) assert(found.get(id)?.status === 'pass', `Missing passing WebKit phone flow: ${id}`);
  return ids.map((id) => found.get(id));
}

function command(argv, cwd, extraEnv = {}, timeout = 10 * 60_000) {
  const child = spawn(argv[0], argv.slice(1), { cwd, env: { ...process.env, ...extraEnv }, stdio: ['ignore', 'inherit', 'inherit'], detached: true });
  let stopped = false;
  let timedOut = false;
  let hard;
  const kill = (signal) => { try { process.kill(-child.pid, signal); } catch {} };
  const timer = setTimeout(() => { timedOut = true; kill('SIGTERM'); hard = setTimeout(() => kill('SIGKILL'), 5000); }, timeout);
  const exit = new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      stopped = true; clearTimeout(timer); clearTimeout(hard);
      kill('SIGKILL'); // Clean up children left in the command's process group.
      code === 0 && !timedOut ? resolve() : reject(new Error(`Project command failed (${timedOut ? 'timeout' : signal ?? code}): ${argv[0]}`));
    });
  });
  // A preview server exits only when stopped, so suppress rejection until its caller checks it.
  exit.catch(() => {});
  return { exit, get stopped() { return stopped; }, async stop() {
    if (!stopped) {
      kill('SIGTERM'); const force = setTimeout(() => kill('SIGKILL'), 5000);
      await exit.catch(() => {}); clearTimeout(force);
    }
  } };
}

async function boundedFile(path, max) {
  const info = await lstat(path);
  assert(info.isFile() && !info.isSymbolicLink() && info.size <= max, `Unsafe or oversized file: ${path}`);
  const bytes = await readFile(path);
  assert(bytes.length <= max, 'File grew beyond its bound.');
  return bytes;
}

async function waitForServer(server, previewBase = '/') {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    assert(!server.stopped, 'Preview command exited before serving localhost:4173.');
    try {
      const response = await fetch(`${ORIGIN}${previewBase}`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) { await response.body?.cancel(); return; }
      await response.body?.cancel();
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Preview did not start on localhost:4173 within 30 seconds.');
}

/** Copy only bounded regular static files. No symlinks, hidden files, source maps or server programs. */
async function copyAssets(root, output, maxBytes = 80 * 1024 * 1024) {
  assert((await lstat(root)).isDirectory() && !(await lstat(root)).isSymbolicLink(), 'Preview root must be a regular directory.');
  const canonicalRoot = await realpath(root);
  let count = 0, bytes = 0, entries = 0;
  async function visit(dir, parts = []) {
    assert(parts.length <= 20, 'Preview asset directory nesting is too deep.');
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      assert(++entries <= 3000, 'Too many preview asset entries.');
      assert(!entry.name.startsWith('.') && !/[\\%:#?\x00-\x1f]/.test(entry.name), 'Unsupported preview asset name.');
      const path = join(dir, entry.name), target = join(output, ...parts, entry.name);
      const info = await lstat(path);
      assert(!info.isSymbolicLink(), 'Preview assets cannot contain symlinks.');
      if (info.isDirectory()) { await mkdir(target, { recursive: true }); await visit(path, [...parts, entry.name]); }
      else {
        assert(info.isFile() && /\.(?:html|css|js|mjs|json|png|jpg|jpeg|gif|svg|ico|webp|avif|woff|woff2|ttf|txt|webmanifest|wasm)$/i.test(entry.name), 'Preview adapter only accepts static web assets.');
        assert(++count <= 2000 && info.size <= 10 * 1024 * 1024 && (bytes += info.size) <= maxBytes, 'Preview assets exceed their size/count limit.');
        assert((await realpath(path)).startsWith(`${canonicalRoot}/`), 'Asset escapes preview root.');
        await copyFile(path, target);
      }
    }
  }
  await mkdir(output, { recursive: true });
  await visit(canonicalRoot);
  assert(count > 0, 'No static preview assets were built.');
  return { count, bytes };
}

async function main(mode) {
  assert.equal(process.getuid(), 1000, 'Browser builds must use the unprivileged user.');
  const { parseBrowserConfig, browserConfigHash, SHA } = await import(`${TOOL_ROOT}/contracts/browser/config.ts`);
  const config = parseBrowserConfig((await boundedFile('/workspace/head/runner.browser.json', 64 * 1024)).toString());
  const roots = { before: '/workspace/base', after: '/workspace/head' };
  if (mode === 'install') {
    for (const root of Object.values(roots)) await command(config.commands.install, root).exit;
    // Project tests use their own locked Playwright/browser versions, separately from the image tools.
    const cli = '/workspace/head/node_modules/.bin/playwright';
    const projectCli = await lstat(cli).catch((error) => { if (error.code !== 'ENOENT') throw error; });
    if (projectCli) {
      assert(projectCli.isSymbolicLink() || projectCli.isFile(), 'Project Playwright CLI must be a file.');
      await command([cli, 'install', 'webkit'], roots.after, { PLAYWRIGHT_BROWSERS_PATH: '/workspace/head/.runner/browsers' }).exit;
    }
    return;
  }
  assert.equal(mode, 'capture', 'Use install or capture.');
  // Fail before running Project commands if CI accidentally leaves external interfaces available.
  const interfaces = require('node:os').networkInterfaces();
  assert(Object.values(interfaces).flat().every((v) => v.internal), 'Browser capture requires Docker --network none.');
  const baseSha = process.env.RUNNER_BASE_SHA, headSha = process.env.RUNNER_HEAD_SHA;
  const treeSha = process.env.RUNNER_TREE_SHA, toolSha = process.env.RUNNER_TOOL_SHA;
  for (const sha of [baseSha, headSha, treeSha, toolSha]) assert(SHA.test(sha ?? ''), 'Missing exact CI commit/tree identity.');
  const identity = { repository: process.env.RUNNER_REPOSITORY, prNumber: Number(process.env.RUNNER_PR_NUMBER), baseSha, headSha,
    workflowRunId: Number(process.env.RUNNER_WORKFLOW_RUN_ID), workflowAttempt: Number(process.env.RUNNER_WORKFLOW_ATTEMPT) };
  assert(/^[\w-]+\/[\w.-]+$/.test(identity.repository ?? '') && identity.prNumber > 0 && identity.workflowRunId > 0 && identity.workflowAttempt > 0, 'Invalid CI workflow identity.');
  const repositoryId = sha256(identity.repository.toLowerCase()).slice(0, 12);
  const previewBase = `/previews/${config.preview.mode === 'tailnet' ? `${repositoryId}/` : ''}${identity.prNumber}/${headSha}/`;
  const fixtureEnv = { RUNNER_BROWSER_FIXTURES: '1', RUNNER_PREVIEW_BASE: previewBase };
  const { chromium, devices } = require(`${TOOL_ROOT}/node_modules/playwright`);
  const fixtureModule = await import(pathToFileURL('/workspace/head/runner.browser.fixture.cjs').href);
  const fixture = fixtureModule.default ?? fixtureModule;
  assert(typeof fixture.setup === 'function' && typeof fixture.ready === 'function' && fixture.flows, 'Provide fixture setup(), ready() and flows in runner.browser.fixture.cjs.');
  const screenshots = [], checks = [];
  await mkdir('/output/screens', { recursive: true });
  // Run the Project's broader checks first: their build scripts may replace dist/.
  // The fixture build rendered below must be the exact bytes later published.
  await mkdir('/workspace/head/.runner', { recursive: true });
  await command(config.commands.check, roots.after, { CI: '1', PLAYWRIGHT_BROWSERS_PATH: '/workspace/head/.runner/browsers' }).exit;
  for (const [phase, root] of Object.entries(roots)) {
    await command(config.commands.build, root, fixtureEnv).exit;
    const server = command(config.commands.preview, root, { ...fixtureEnv, RUNNER_BROWSER_PORT: '4173' });
    let browser;
    try {
      await waitForServer(server, previewBase);
      browser = await chromium.launch({ headless: true });
      for (const c of config.cases) for (const device of ['phone', 'desktop']) {
        if (phase === 'before' && c.newScreen) continue;
        const context = await browser.newContext({ ...(device === 'phone' ? devices['iPhone 14 Pro Max'] : { viewport: { width: 1440, height: 1000 } }), serviceWorkers: 'block' });
        try {
          await context.route('**/*', (route) => new URL(route.request().url()).origin === ORIGIN ? route.continue() : route.abort('blockedbyclient'));
          const page = await context.newPage(), errors = [];
          page.on('pageerror', (error) => errors.push(error.message));
          await fixture.setup({ page, fixture: c.fixture });
          const response = await page.goto(`${ORIGIN}${previewBase}${c.path.slice(1)}`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
          assert(response?.ok(), `Could not render ${phase} ${c.id}.`);
          await fixture.ready({ page, caseId: c.id, fixture: c.fixture });
          await page.evaluate(() => document.fonts.ready);
          assert(!errors.length, `Client error in ${phase} ${c.id}: ${errors[0]}`);
          const path = `screens/${phase}-${device}-${c.id}.png`;
          const png = await page.screenshot({ animations: 'disabled' });
          assert(png.length > 100 && png.length <= 10 * 1024 * 1024, 'Screenshot size is invalid.');
          await writeFile(join('/output', path), png, { flag: 'wx' });
          screenshots.push({ caseId: c.id, fixture: c.fixture, device, phase, sha: phase === 'before' ? baseSha : headSha, path, hash: sha256(png), bytes: png.length });
          if (phase === 'after') checks.push({ id: c.id, browser: 'chromium', device, status: 'pass' });
        } finally { await context.close(); }
      }
    } finally { await browser?.close(); await server.stop(); }
  }
  // Only the head needs the current core-flow suite. The before images use that same fixture adapter.
  // The image owns this Playwright Test config and forces WebKit, phone dimensions and no retries.
  // Project flows receive its page/expect rather than selecting their own engine or claiming results.
  await command(['node', `${TOOL_ROOT}/node_modules/@playwright/test/cli.js`, 'test', '--config', `${TOOL_ROOT}/ci.playwright.cjs`], roots.after,
    { ...fixtureEnv, RUNNER_FLOW_IDS: JSON.stringify(config.corePhoneFlows), PLAYWRIGHT_JSON_OUTPUT_FILE: '/output/webkit.json' }).exit;
  checks.push(...webKitResults(JSON.parse((await boundedFile('/output/webkit.json', 10 * 1024 * 1024)).toString()), config.corePhoneFlows));
  const assetRoot = resolve(roots.after, config.preview.directory ?? 'dist');
  assert((await realpath(assetRoot)).startsWith(`${await realpath(roots.after)}/`), 'Preview directory escapes the head checkout.');
  await boundedFile(join(assetRoot, 'index.html'), 10 * 1024 * 1024);
  const assets = await copyAssets(assetRoot, '/output/assets');
  const bundle = { version: 1, ...identity, configHash: browserConfigHash(config),
    suiteHash: sha256(`runner-browser-suite-v1\n${treeSha}\n${toolSha}\n`), toolSha, treeSha,
    checks, screenshots, newScreens: config.cases.filter((c) => c.newScreen).map((c) => c.id), assets };
  assert(screenshots.reduce((n, s) => n + s.bytes, 0) <= 100 * 1024 * 1024, 'Screenshot bundle exceeds its size bound.');
  await writeFile('/output/build.json', JSON.stringify(bundle), { flag: 'wx' });
  await writeFile('/output/config.json', JSON.stringify(config), { flag: 'wx' });
  console.log('Before/after phone and desktop screenshots, WebKit core flows and isolated static build passed.');
}

module.exports = { webKitResults, copyAssets, sha256 };
if (require.main === module) main(process.argv[2]).catch((error) => { console.error(error.message); process.exitCode = 1; });
