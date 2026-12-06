// Trusted CI host coordinator. Project code executes only in containers, never on this host.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const SHA = /^[a-f0-9]{40}$/;
const env = process.env;
const tools = fileURLToPath(new URL('..', import.meta.url));
const git = async (cwd, ref) => (await exec('git', ['rev-parse', ref], { cwd })).stdout.trim();
const run = (argv) => new Promise((resolve, reject) => {
  const child = spawn(argv[0], argv.slice(1), { stdio: 'inherit' });
  child.on('error', reject);
  child.on('exit', (code, signal) => code === 0 ? resolve() : reject(new Error(`${argv[0]} failed (${signal ?? code}).`)));
});

async function main() {
  const repository = env.GITHUB_REPOSITORY;
  const baseSha = env.RUNNER_BASE_SHA, headSha = env.RUNNER_HEAD_SHA;
  const prNumber = Number(env.RUNNER_PR_NUMBER);
  assert(SHA.test(baseSha ?? '') && SHA.test(headSha ?? '') && Number.isSafeInteger(prNumber) && prNumber > 0, 'CI requires exact base/head commits and a PR number.');
  assert(/^[\w-]+\/[\w.-]+$/.test(repository ?? ''), 'Invalid repository.');
  const response = await fetch(`https://api.github.com/repos/${repository}/pulls/${prNumber}`, {
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(30_000),
  });
  assert(response.ok, 'Could not independently verify the PR identity.');
  const pr = await response.json();
  assert(pr.state === 'open' && pr.head.repo.full_name === repository && pr.base.repo.full_name === repository, 'Only open, same-repository PRs can build private previews.');
  assert(pr.head.sha === headSha && pr.base.sha === baseSha, 'The PR changed; rebuild its current base/head.');
  const base = resolve(env.RUNNER_BASE_DIR), head = resolve(env.RUNNER_HEAD_DIR), output = resolve(env.RUNNER_OUTPUT_DIR);
  assert(await git(base, 'HEAD') === baseSha && await git(head, 'HEAD') === headSha, 'Checkout identity does not match the PR.');
  let toolSha = await git(tools, 'HEAD');
  const publicTools = env.RUNNER_PUBLIC_TOOLS === '1';
  if (publicTools) {
    const manifest = JSON.parse(await readFile(join(tools, 'manifest.json'), 'utf8'));
    assert(manifest.version === 1 && SHA.test(manifest.sourceSha) && manifest.sourceSha === env.RUNNER_APPROVED_TOOL_SHA, 'Invalid public browser tool manifest.');
    for (const [path, hash] of Object.entries(manifest.files)) {
      assert(!path.startsWith('/') && !path.split('/').includes('..'), 'Unsafe public tool path.');
      const bytes = await readFile(join(tools, path));
      assert(createHash('sha256').update(bytes).digest('hex') === hash, 'Public browser tool hash mismatch.');
    }
    toolSha = manifest.sourceSha;
  }
  const treeSha = await git(head, 'HEAD^{tree}');
  assert(SHA.test(toolSha) && SHA.test(treeSha));
  const workspace = await mkdtemp(join(tmpdir(), 'runner-browser-build-'));
  const image = `runner-browser-build:${toolSha}`;
  try {
    // Checkout credentials and Git internals are never mounted into the Project containers.
    for (const [source, name] of [[base, 'base'], [head, 'head']]) {
      await cp(source, join(workspace, name), { recursive: true, filter: (path) => !path.split('/').includes('.git') });
    }
    await rm(output, { recursive: true, force: true });
    await mkdir(output, { recursive: true });
    await run(['docker', 'build', '-f', join(tools, publicTools ? 'docker/browser-review.Dockerfile' : 'docker/agent.Dockerfile'), '-t', image, tools]);
    const mounts = ['-v', `${workspace}:/workspace`, '-v', `${output}:/output`];
    await run(['docker', 'run', '--rm', '--user', '0:0', ...mounts, image, 'chown', '-R', '1000:1000', '/workspace', '/output']);
    const common = ['docker', 'run', '--rm', '--init', '--user', '1000:1000', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--pids-limit', '512', '--memory', '3g', '--cpus', '2', '--shm-size', '1g', ...mounts];
    await run([...common, image, 'node', '/opt/browser-tools/ci.cjs', 'install']);
    const identity = {
      RUNNER_BASE_SHA: baseSha, RUNNER_HEAD_SHA: headSha, RUNNER_TREE_SHA: treeSha, RUNNER_TOOL_SHA: toolSha,
      RUNNER_REPOSITORY: repository, RUNNER_PR_NUMBER: String(prNumber),
      RUNNER_WORKFLOW_RUN_ID: env.GITHUB_RUN_ID, RUNNER_WORKFLOW_ATTEMPT: env.GITHUB_RUN_ATTEMPT,
    };
    const args = Object.entries(identity).flatMap(([name, value]) => { assert(value, `Missing ${name}`); return ['-e', `${name}=${value}`]; });
    await run([...common, '--network', 'none', ...args, image, 'node', '/opt/browser-tools/ci.cjs', 'capture']);
  } finally {
    // Container-created files use uid 1000 on Linux. Cleanup through the same bounded mount.
    await run(['docker', 'run', '--rm', '--user', '0:0', '-v', `${workspace}:/workspace`, image, 'rm', '-rf', '/workspace/base', '/workspace/head']).catch(() => {});
    await rm(workspace, { recursive: true, force: true }).catch(() => {});
  }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
