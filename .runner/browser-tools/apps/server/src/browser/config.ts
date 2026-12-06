import { createHash } from 'node:crypto';
import { globToRegex } from '../pipeline/merge.ts';

export const BROWSER_CONFIG_FILE = 'runner.browser.json';
export const MAX_CONFIG_BYTES = 64 * 1024;
export const SHA = /^[a-f0-9]{40}$/;
export const HASH = /^[a-f0-9]{64}$/;
export const NAME = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;

export class BrowserContractError extends Error {}

export interface BrowserConfig {
  version: 1;
  uiPaths: string[];
  nonUiPaths: string[];
  /** Argv, never shell source. No credentials or environment values belong here. */
  commands: { install: string[]; build: string[]; preview: string[]; check: string[] };
  cases: { id: string; path: string; fixture: string; newScreen: boolean }[];
  corePhoneFlows: string[];
  preview: { mode: 'cloud' | 'tailnet'; origin: string; directory?: string; isolatedData: true; liveIntegrations: false };
  production?: { versionPath: string; assertions: { id: string; path: string; selector: string; text?: string }[] };
}

export function contract(condition: unknown, message: string): asserts condition {
  if (!condition) throw new BrowserContractError(message);
}

export function object(value: unknown, where: string): Record<string, unknown> {
  contract(value !== null && typeof value === 'object' && !Array.isArray(value), `${where} must be an object.`);
  return value as Record<string, unknown>;
}

export function keys(value: Record<string, unknown>, allowed: string[], where: string) {
  contract(Object.keys(value).every((k) => allowed.includes(k)), `${where} has unsupported fields; credentials do not belong in browser configuration or evidence.`);
}

export function string(value: unknown, where: string, max = 2048): string {
  contract(typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\x00-\x1f\x7f]/.test(value), `${where} must be a nonempty string of at most ${max} characters without control characters.`);
  return value;
}

export function list(value: unknown, where: string, max = 100): unknown[] {
  contract(Array.isArray(value) && value.length <= max, `${where} must be a list of at most ${max} entries.`);
  return value;
}

export function identifier(value: unknown, where: string): string {
  const id = string(value, where, 80);
  contract(NAME.test(id), `${where} must be a stable identifier (letters, digits, hyphens or underscores).`);
  return id;
}

export function unique<T>(values: T[], where: string): T[] {
  contract(new Set(values).size === values.length, `${where} must not contain duplicates.`);
  return values;
}

/** Validate after decoding too: encoded dot segments and separators are not safe file names. */
export function relativePath(value: unknown, where: string, glob = false): string {
  const path = string(value, where, 500);
  contract(!path.startsWith('/') && !/[\\%:#?]/.test(path) && !path.split('/').some((p) => p === '.' || p === '..' || p === ''), `${where} must be a relative repository path without traversal or URL encoding.`);
  contract(glob || !/[*]/.test(path), `${where} must be a file path, not a glob.`);
  return path;
}

export function routePath(value: unknown, where: string, allowHash = false): string {
  const path = string(value, where, 500);
  contract(path.startsWith('/') && !path.startsWith('//') && !/[\\?]/.test(path) && (allowHash || !path.includes('#')), `${where} must be an application path without an origin or query.`);
  let decoded: string;
  try { decoded = decodeURIComponent(path); } catch { throw new BrowserContractError(`${where} has invalid URL encoding.`); }
  contract(!/[\\%\x00-\x1f\x7f]/.test(decoded) && !decoded.startsWith('//') && !decoded.split('/').some((p) => p === '.' || p === '..'), `${where} contains an unsafe path.`);
  return path;
}

export function httpsUrl(value: unknown, where: string): URL {
  const raw = string(value, where);
  let url: URL;
  try { url = new URL(raw); } catch { throw new BrowserContractError(`${where} must be an HTTPS URL.`); }
  contract(url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash, `${where} must use HTTPS without credentials, query or fragment.`);
  return url;
}

export function parseJson(value: string, where: string, max: number): unknown {
  contract(Buffer.byteLength(value) <= max, `${where} is too large.`);
  try { return JSON.parse(value); } catch { throw new BrowserContractError(`${where} is not valid JSON.`); }
}

export function parseBrowserConfig(input: unknown): BrowserConfig {
  const c = object(typeof input === 'string' ? parseJson(input, BROWSER_CONFIG_FILE, MAX_CONFIG_BYTES) : input, BROWSER_CONFIG_FILE);
  keys(c, ['version', 'uiPaths', 'nonUiPaths', 'commands', 'cases', 'corePhoneFlows', 'preview', 'production'], BROWSER_CONFIG_FILE);
  contract(c.version === 1, 'Unsupported browser configuration version.');
  const patterns = (v: unknown, name: string) => unique(list(v, name).map((p) => relativePath(p, name, true)), name);
  const uiPaths = patterns(c.uiPaths, 'uiPaths');
  contract(uiPaths.length > 0, 'At least one UI path pattern is required.');
  const nonUiPaths = patterns(c.nonUiPaths ?? [], 'nonUiPaths');
  const rawCommands = object(c.commands, 'commands');
  keys(rawCommands, ['install', 'build', 'preview', 'check'], 'commands');
  const argv = (name: string) => {
    const args = list(rawCommands[name], `commands.${name}`, 40).map((v) => string(v, `commands.${name}`, 1000));
    contract(args.length > 0, `commands.${name} needs an executable.`);
    // Executed with execFile/spawn, not a shell. Arbitrary Project programs remain isolated in containers.
    return args;
  };
  const commands = { install: argv('install'), build: argv('build'), preview: argv('preview'), check: argv('check') };
  const cases = list(c.cases, 'cases', 100).map((entry) => {
    const v = object(entry, 'case');
    keys(v, ['id', 'path', 'fixture', 'newScreen'], 'case');
    contract(v.newScreen === undefined || typeof v.newScreen === 'boolean', 'newScreen must be a boolean.');
    return { id: identifier(v.id, 'case.id'), path: routePath(v.path, 'case.path', true), fixture: identifier(v.fixture, 'case.fixture'), newScreen: v.newScreen === true };
  });
  contract(cases.length > 0, 'At least one screenshot case is required.');
  unique(cases.map((v) => v.id), 'case identifiers');
  const corePhoneFlows = unique(list(c.corePhoneFlows, 'corePhoneFlows', 50).map((v) => identifier(v, 'corePhoneFlows')), 'corePhoneFlows');
  contract(corePhoneFlows.length > 0, 'At least one important phone flow is required.');
  const p = object(c.preview, 'preview');
  keys(p, ['mode', 'origin', 'directory', 'isolatedData', 'liveIntegrations'], 'preview');
  contract(p.mode === 'cloud' || p.mode === 'tailnet', 'Unknown preview mode.');
  contract(p.isolatedData === true && p.liveIntegrations === false, 'Previews must use isolated test data and disable live integrations.');
  const origin = httpsUrl(p.origin, 'preview.origin');
  contract(origin.pathname === '/', 'preview.origin must contain only the origin.');
  if (p.mode === 'tailnet') contract(origin.hostname.endsWith('.ts.net'), 'Tailnet previews require a private ts.net origin.');
  const preview: BrowserConfig['preview'] = { mode: p.mode, origin: origin.origin, ...(p.directory === undefined ? {} : { directory: relativePath(p.directory, 'preview.directory') }), isolatedData: true, liveIntegrations: false };
  const production = c.production === undefined ? undefined : parseProductionConfig(c.production);
  return { version: 1, uiPaths, nonUiPaths, commands, cases, corePhoneFlows, preview, ...(production ? { production } : {}) };
}

export function parseProductionConfig(input: unknown): NonNullable<BrowserConfig['production']> {
  const p = object(input, 'production');
  keys(p, ['versionPath', 'assertions'], 'production');
  const assertions = list(p.assertions, 'production.assertions', 30).map((v) => {
    const a = object(v, 'assertion');
    keys(a, ['id', 'path', 'selector', 'text'], 'assertion');
    return { id: identifier(a.id, 'assertion.id'), path: routePath(a.path, 'assertion.path', true), selector: string(a.selector, 'assertion.selector', 500), ...(a.text === undefined ? {} : { text: string(a.text, 'assertion.text', 500) }) };
  });
  contract(assertions.length > 0, 'Production checks need at least one read-only assertion.');
  unique(assertions.map((v) => v.id), 'production assertion identifiers');
  return { versionPath: routePath(p.versionPath, 'production.versionPath'), assertions };
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, canonical(v)]));
  return value;
}

export const browserConfigHash = (config: BrowserConfig) => createHash('sha256').update(JSON.stringify(canonical(config))).digest('hex');

/** Never exempt uncertain/backend/dependency changes simply because the Task calls itself non-UI. */
export function classifyBrowserChange(files: string[], scope: 'ui' | 'non-ui' | 'unknown' = 'unknown', config?: BrowserConfig): { required: boolean; reason: string } {
  const matches = (file: string, patterns: string[]) => patterns.some((p) => globToRegex(p).test(file));
  if (scope === 'ui') return { required: true, reason: 'The Task changes a web interface.' };
  if (!files.length || files.some((f) => /(^|\/)(package\.json|(?:pnpm|package|yarn|bun)[^/]*lock[^/]*|runner\.browser\.json)$/.test(f))) {
    return { required: true, reason: 'Dependency, browser configuration or unknown changes need Review evidence.' };
  }
  if (config && files.some((f) => matches(f, config.uiPaths))) return { required: true, reason: 'Changed files match this Project’s UI paths.' };
  const nonUi = ['docs/**', '*.md', 'LICENSE', 'LICENSE.*', ...(config?.nonUiPaths ?? [])];
  if (files.every((f) => matches(f, nonUi))) return { required: false, reason: 'All changed files are known non-UI paths.' };
  return { required: true, reason: config ? 'The effect on the interface is uncertain.' : 'Set up browser checks for this Project first.' };
}
