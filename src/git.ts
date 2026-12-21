import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import type { ExecFn } from './tirion.js';
import { CAPS } from './policy.js';

const execFileAsync = promisify(execFile);

export function branchNameForIssue(issueKey: string): string {
  const hash = createHash('sha256').update(issueKey).digest('hex').slice(0, 12);
  return `nightledger/sonar-${hash}`;
}

export async function checkoutBranch(cwd: string, branch: string, execFn: ExecFn = async (cmd, args, opts) => execFileAsync(cmd, args, { cwd: opts.cwd, timeout: opts.timeoutMs })): Promise<void> {
  await execFn('git', ['checkout', '-B', branch], { cwd, timeoutMs: 30000 });
}

export async function diffStats(cwd: string, baseRef: string = 'HEAD', execFn: ExecFn = async (cmd, args, opts) => execFileAsync(cmd, args, { cwd: opts.cwd, timeout: opts.timeoutMs })): Promise<{ files: string[]; insertions: number; deletions: number; totalLines: number }> {
  const diffRange = baseRef === 'HEAD' ? 'HEAD' : `${baseRef}...HEAD`;
  const { stdout } = await execFn('git', ['--no-pager', 'diff', '--numstat', diffRange], { cwd, timeoutMs: 30000 });
  const lines = stdout.trim().split('\n');
  let insertions = 0;
  let deletions = 0;
  const files: string[] = [];

  for (const line of lines) {
    if (!line) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;

    const ins = parts[0] === '-' ? 0 : Number.parseInt(parts[0], 10);
    const del = parts[1] === '-' ? 0 : Number.parseInt(parts[1], 10);
    const file = parts[2];

    insertions += ins;
    deletions += del;
    files.push(file);
  }

  return { files, insertions, deletions, totalLines: insertions + deletions };
}

export function withinCaps(stats: { files: string[]; totalLines: number }): { ok: boolean; reason: string } {
  if (stats.files.length > CAPS.maxFilesPerFix) {
    return { ok: false, reason: `Too many files: ${stats.files.length} (max ${CAPS.maxFilesPerFix})` };
  }
  if (stats.totalLines > CAPS.maxDiffLines) {
    return { ok: false, reason: `Too many lines: ${stats.totalLines} (max ${CAPS.maxDiffLines})` };
  }
  const blocked = ['package.json','package-lock.json','yarn.lock','pnpm-lock.yaml','tsconfig.json','.github/','sonar-project.properties'];
  for (const file of stats.files) {
    if (file.includes('test') || file.includes('spec')) {
      return { ok: false, reason: `Test file edited: ${file}` };
    }
    if (blocked.some(b => file === b || file.startsWith(b))) {
      return { ok: false, reason: `Config or lockfile edited: ${file}` };
    }
  }
  return { ok: true, reason: 'Within caps' };
}

export async function commitAndPush(cwd: string, branch: string, message: string, execFn: ExecFn = async (cmd, args, opts) => execFileAsync(cmd, args, { cwd: opts.cwd, timeout: opts.timeoutMs })): Promise<void> {
  await execFn('git', ['add', '-A'], { cwd, timeoutMs: 30000 });
  await execFn('git', ['commit', '-m', message], { cwd, timeoutMs: 30000 });
  await execFn('git', ['push', '-u', 'origin', branch], { cwd, timeoutMs: 30000 });
}

export async function findOpenPr(cwd: string, branch: string, execFn: ExecFn = async (cmd, args, opts) => execFileAsync(cmd, args, { cwd: opts.cwd, timeout: opts.timeoutMs })): Promise<string | null> {
  try {
    const { stdout } = await execFn('gh', ['pr', 'list', '--head', branch, '--state', 'open', '--json', 'url', '--limit', '1'], { cwd, timeoutMs: 30000 });
    const prs = JSON.parse(stdout);
    return prs.length > 0 ? prs[0].url : null;
  } catch {
    return null;
  }
}

export async function createDraftPr(cwd: string, branch: string, title: string, body: string, execFn: ExecFn = async (cmd, args, opts) => execFileAsync(cmd, args, { cwd: opts.cwd, timeout: opts.timeoutMs })): Promise<string> {
  const existing = await findOpenPr(cwd, branch, execFn);
  if (existing) return existing;

  const { stdout } = await execFn('gh', ['pr', 'create', '--draft', '--head', branch, '--title', title, '--body', body], { cwd, timeoutMs: 30000 });
  return stdout.trim();
}
