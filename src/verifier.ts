import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { diffStats, withinCaps } from './git.js';
import type { ExecFn } from './tirion.js';

const execFileAsync = promisify(execFile);

export interface Proof {
  ok: boolean;
  testsPassed: boolean;
  files: string[];
  totalLines: number;
  reasons: string[];
}

export async function verifyFix(options: {
  cwd: string;
  testCommand?: string[];
  baseRef?: string;
  execFn?: ExecFn;
  expectedFile?: string;
}): Promise<Proof> {
  const {
    cwd,
    testCommand = ['npm', 'test'],
    baseRef,
    expectedFile,
    execFn = async (cmd, args, opts) => execFileAsync(cmd, args, { cwd: opts.cwd, timeout: opts.timeoutMs })
  } = options;

  const reasons: string[] = [];
  let testsPassed = false;

  const stats = await diffStats(cwd, baseRef, execFn);
  const caps = withinCaps(stats);

  if (!caps.ok) {
    reasons.push(caps.reason);
  }

  if (expectedFile && !stats.files.includes(expectedFile)) {
    reasons.push(`Flagged file not changed: ${expectedFile}`);
  }

  if (stats.files.length === 0) {
    reasons.push('No files changed');
  }

  try {
    await execFn(testCommand[0], testCommand.slice(1), { cwd, timeoutMs: 180000 });
    testsPassed = true;
  } catch (e) {
    reasons.push('Tests failed');
  }

  const ok = testsPassed && caps.ok && stats.files.length > 0 && reasons.length === 0;

  return {
    ok,
    testsPassed,
    files: stats.files,
    totalLines: stats.totalLines,
    reasons,
  };
}
