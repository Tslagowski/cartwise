// Only used in the secret-free, network-disabled browser-check container.
const { spawn } = require('node:child_process');
const { readFileSync } = require('node:fs');
async function main() {
  const { parseBrowserConfig } = await import('/opt/browser-tools/contracts/browser/config.ts');
  const config = parseBrowserConfig(readFileSync('/workspace/head/runner.browser.json', 'utf8'));
  const child = spawn(config.commands.preview[0], config.commands.preview.slice(1), {
    cwd: '/workspace/head', env: { ...process.env, RUNNER_BROWSER_PORT: '4173', RUNNER_BROWSER_FIXTURES: '1' }, stdio: 'inherit',
  });
  child.on('error', () => process.exit(1));
  child.on('exit', (code) => process.exit(code ?? 1));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
}
main().catch(() => process.exit(1));
