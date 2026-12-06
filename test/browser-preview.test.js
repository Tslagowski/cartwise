import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));

test('fixture artifacts exclude local exports and photos from app directories', async () => {
  const checkout = await mkdtemp(resolve(tmpdir(), 'cartwise-preview-privacy-'));
  try {
    for (const path of ['index.html', 'styles.css', 'src', 'icons', 'vendor', 'experimental/wardrobe', 'scripts']) {
      await mkdir(resolve(checkout, path, '..'), { recursive: true });
      await cp(resolve(root, path), resolve(checkout, path), { recursive: true });
    }
    await writeFile(resolve(checkout, 'src/personal-export.json'), '{"private":true}');
    await writeFile(resolve(checkout, 'experimental/wardrobe/personal-photo.png'), 'personal image');
    await run(process.execPath, [resolve(checkout, 'scripts/browser-preview.mjs'), 'build'], {
      env: { ...process.env, RUNNER_BROWSER_FIXTURES: '1', RUNNER_PREVIEW_BASE: '/review/head/' },
    });
    for (const path of ['src/personal-export.json', 'experimental/wardrobe/personal-photo.png']) {
      await assert.rejects(readFile(resolve(checkout, 'dist', path)), { code: 'ENOENT' });
    }
    assert.match(await readFile(resolve(checkout, 'dist/index.html'), 'utf8'), /Preview · sample data/);
    assert.match(await readFile(resolve(checkout, 'dist/src/db.js'), 'utf8'), /cartwise-fixture--review-head-/);
  } finally {
    await rm(checkout, { recursive: true, force: true });
  }
});
