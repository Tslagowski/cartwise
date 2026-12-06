import type { projects, tasks } from '../db/schema.ts';

type TaskRow = typeof tasks.$inferSelect;
type ProjectRow = typeof projects.$inferSelect;

/** A Protected path pattern: `dir/` (everything under it), `*` within a segment, `**` across them. */
export function globToRegex(pattern: string): RegExp {
  const p = pattern.trim().replace(/^\/+/, '');
  const dir = p.endsWith('/');
  let re = '';
  for (let i = 0; i < p.length; i++) {
    const ch = p[i]!;
    if (ch === '*' && p[i + 1] === '*') {
      re += '.*';
      i++;
      if (p[i + 1] === '/') i++;
    } else if (ch === '*') re += '[^/]*';
    else if (ch === '?') re += '[^/]';
    else re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}${dir ? '.*' : '(/.*)?'}$`);
}

/** The changed files that touch a Protected path. */
export function protectedHits(files: string[], patterns: string[]): string[] {
  const res = patterns.filter((p) => p.trim()).map(globToRegex);
  return [...new Set(files.filter((f) => res.some((r) => r.test(f))))];
}

// Runner's own verification and deployment policy requires an explicit owner review.
export function projectProtectedHits(project: Pick<ProjectRow, 'repo' | 'protectedPaths'>, files: string[]): string[] {
  const policy = project.repo?.toLowerCase() === 'tslagowski/project-runner'
    ? ['.github/', 'ci-runner/', 'scripts/lean-ci*', 'scripts/deploy.sh', 'Dockerfile', 'docker-compose.yml', 'docker/', '.dockerignore', 'apps/server/src/pipeline/merge.ts']
    : [];
  return protectedHits(files, [...project.protectedPaths, ...policy]);
}

export type MergeGate =
  | { ok: true }
  | { ok: false; wait: true; why: string }
  | { ok: false; wait: false; needsMe: string };

/**
 * FR-T7: auto-merge when CI is green on the PR's head and the Cross-review passed (the ready-check is
 * implied: a Task only reaches `ready` through it or my label). Not for a review-required or restricted
 * Project, nor when a Protected path changed: those need me (the Review card, FR-P4).
 */
export function mergeGate(task: TaskRow, project: ProjectRow, headSha: string, files: string[]): MergeGate {
  if (task.ciGreenSha !== headSha) return { ok: false, wait: true, why: 'CI isn\'t green on the latest commit yet.' };
  if (task.reviewStatus !== 'pass') return { ok: false, wait: true, why: 'The Cross-review hasn\'t passed yet.' };
  if (project.profile === 'review_required') return { ok: false, wait: false, needsMe: 'Ready to merge: this Project needs your review first.' };
  if (project.profile === 'restricted') return { ok: false, wait: false, needsMe: 'Ready to merge: this Project is restricted, so it needs your approval.' };
  const hits = projectProtectedHits(project, files);
  if (hits.length) return { ok: false, wait: false, needsMe: `Ready to merge, but it changes Protected paths: ${hits.slice(0, 5).join(', ')}${hits.length > 5 ? '…' : ''}.` };
  return { ok: true };
}

/** A rough risk level for the Review card (FR-P4): size of the change and what it touches. */
export function riskOf(opts: { additions: number; deletions: number; changedFiles: number; protectedHits: number; size: TaskRow['size'] }): 'low' | 'medium' | 'high' {
  const lines = opts.additions + opts.deletions;
  if (opts.protectedHits > 0 || lines > 800 || opts.changedFiles > 25 || opts.size === 'L') return 'high';
  if (lines > 200 || opts.changedFiles > 8 || opts.size === 'M') return 'medium';
  return 'low';
}
