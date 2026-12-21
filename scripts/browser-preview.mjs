import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cp, mkdir, readFile, rm, stat, lstat, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'dist');
const prefix = process.env.RUNNER_PREVIEW_BASE || '/';
assert(/^\/(?:[a-zA-Z0-9_-]+\/)*$/.test(prefix), 'Use a safe absolute preview prefix with a trailing slash.');
const mode = process.argv[2];
if (mode === 'build') {
  assert(process.env.RUNNER_BROWSER_FIXTURES === '1', 'Fixture builds require RUNNER_BROWSER_FIXTURES=1.');
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  // Deliberately enumerate runtime assets: local exports and photos must never
  // enter the artifact, even when this builder runs in a personal checkout.
  const assets = [
    'experimental/wardrobe/app.js',
    'experimental/wardrobe/index.html',
    'experimental/wardrobe/manifest.webmanifest',
    'experimental/wardrobe/model.js',
    'experimental/wardrobe/photo.js',
    'experimental/wardrobe/storage.js',
    'experimental/wardrobe/style.css',
    'experimental/wardrobe/sw.js',
    'icons/apple-touch-icon.png',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/icon.svg',
    'index.html',
    'src/app.js',
    'src/db.js',
    'src/lib/backup.js',
    'src/lib/categorize.js',
    'src/lib/linkfill.js',
    'src/lib/migrate.js',
    'src/lib/notes.js',
    'src/lib/restock.js',
    'src/lib/search.js',
    'src/lib/sizes.js',
    'src/lib/spark.js',
    'src/lib/stats.js',
    'src/lib/units.js',
    'src/lib/wantsort.js',
    'src/scanner.js',
    'styles.css',
    'vendor/zxing.min.js',
  ];
  for (const path of assets) {
    const source = resolve(root, path);
    assert((await lstat(source)).isFile(), `Preview asset must be a regular file: ${path}`);
    await mkdir(dirname(resolve(output, path)), { recursive: true });
    await cp(source, resolve(output, path));
  }
  const namespace = 'cartwise-fixture-' + prefix.replaceAll('/', '-');
  const databases = { cartwise: namespace, wardrobe: namespace + '-wardrobe' };
  async function transform(path, change) {
    const target = resolve(output, path);
    await writeFile(target, change(await readFile(target, 'utf8')));
  }
  await transform('src/db.js', (text) => {
    assert(text.includes("const DB_NAME = 'cartwise';"), 'Review Cartwise database changes before building fixtures.');
    return text.replace("const DB_NAME = 'cartwise';", `const DB_NAME = ${JSON.stringify(databases.cartwise)};`);
  });
  await transform('experimental/wardrobe/storage.js', (text) => {
    assert(text.includes("export const DATABASE = 'cartwise-wardrobe-experimental';"), 'Review Wardrobe storage changes before building fixtures.');
    return text.replace("export const DATABASE = 'cartwise-wardrobe-experimental';", `export const DATABASE = ${JSON.stringify(databases.wardrobe)};`);
  });
  await writeFile(resolve(output, 'fixtures.js'), `export const DATABASES = ${JSON.stringify(databases)};\n` + await readFile(resolve(root, 'scripts/browser-fixtures.js'), 'utf8'));
  for (const [html, entry, fixturePath] of [
    ['index.html', 'src/app.js', './fixtures.js'],
    ['experimental/wardrobe/index.html', 'app.js', '../../fixtures.js'],
  ]) {
    await transform(html, (text) => text
      .replace(/<link[^>]+rel="(?:manifest|apple-touch-icon)"[^>]*>/g, '')
      .replace(`<script type="module" src="${entry}"></script>`,
        `<script type="module">import { seedFixtures } from '${fixturePath}'; await seedFixtures(); await import('./${entry}');</script>`)
      .replace("localStorage.getItem('textSize')", `localStorage.getItem(${JSON.stringify(namespace + ':textSize')})`)
      .replace('<body>', '<body><p style="margin:0;padding:8px;background:#fbebc7;color:#654309;text-align:center">Preview · sample data</p>'));
  }
  for (const app of ['src/app.js', 'experimental/wardrobe/app.js']) {
    await transform(app, (text) => text
      .replace('localStorage.getItem(key)', `localStorage.getItem(${JSON.stringify(namespace + ':')} + key)`)
      .replace('localStorage.setItem(key, val)', `localStorage.setItem(${JSON.stringify(namespace + ':')} + key, val)`)
      .replace("'serviceWorker' in navigator", 'false')
      .replace("navigator.serviceWorker.register(", 'Promise.reject('));
  }
  console.log('Built isolated Cartwise fixtures at ' + prefix);
} else if (mode === 'serve') {
  const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      if (!['GET', 'HEAD'].includes(request.method) || !url.pathname.startsWith(prefix)) {
        response.writeHead(404).end(); return;
      }
      const path = resolve(output, decodeURIComponent(url.pathname.slice(prefix.length)) || 'index.html');
      if (path !== output && !path.startsWith(output + sep)) { response.writeHead(404).end(); return; }
      const info = await stat(path);
      const file = info.isDirectory() ? resolve(path, 'index.html') : path;
      const bytes = await readFile(file);
      response.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      response.end(request.method === 'HEAD' ? undefined : bytes);
    } catch { response.writeHead(404).end(); }
  });
  server.listen(Number(process.env.RUNNER_BROWSER_PORT || 4173), '127.0.0.1');
} else {
  throw new Error('Use build or serve.');
}
