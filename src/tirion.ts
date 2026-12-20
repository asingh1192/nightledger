import type { SonarIssue } from './sonar.js';
import { filePathOf } from './sonar.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export function buildFixPrompt(issue: SonarIssue): string {
  return `fix exactly this one SonarQube issue in file ${filePathOf(issue)} at line ${issue.line ?? 'unknown'}: ${issue.message} (rule ${issue.rule}); make the smallest possible change; do not change behaviour; do not edit, delete, or weaken any test; do not touch any other file; if the fix is not clearly behaviour-preserving, make no change and say why; do not commit, do not create branches, do not push.`;
}

export type ExecFn = (cmd: string, args: string[], opts: { cwd: string; timeoutMs: number }) => Promise<{ stdout: string; stderr: string }>;

export interface TirionResult {
  ok: boolean;
  finalText: string;
  raw: string;
  costUsd?: number;
  tokensIn?: number;
  tokensOut?: number;
}

export function findNested(obj: any, keys: string[]): number | undefined {
  if (typeof obj !== 'object' || obj === null) return undefined;
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, key) && typeof obj[key] === 'number') {
      return obj[key];
    }
  }
  for (const value of Object.values(obj)) {
    const found = findNested(value, keys);
    if (found !== undefined) return found;
  }
  return undefined;
}

export async function runTirionFix(options: { cwd: string; issue: SonarIssue; timeoutMs?: number; execFn?: ExecFn }): Promise<TirionResult> {
  const { cwd, issue, timeoutMs = 300000, execFn = async (cmd, args, opts) => execFileAsync(cmd, args, { cwd: opts.cwd, timeout: opts.timeoutMs }) } = options;

  try {
    const { stdout } = await execFn('tirion', [
      '--access', 'workspace',
      '--prompt-permission-mode', 'allow-and-record',
      '--cd', cwd,
      '--format', 'result-json',
      '--prompt', buildFixPrompt(issue)
    ], { cwd, timeoutMs });

    try {
      const result = JSON.parse(stdout);
      
      const costKeys = ['costUsd', 'cost_usd', 'total_cost_usd', 'estimated_cost_usd'];
      const inKeys = ['tokensIn', 'input_tokens', 'prompt_tokens'];
      const outKeys = ['tokensOut', 'output_tokens', 'completion_tokens'];
      
      return {
        ok: ['success','completed','done'].includes(result.outcome?.status ?? result.status),
        finalText: result.final_text || result.finalText || '',
        costUsd: result.usage?.turn?.estimated_usd_micros ? result.usage.turn.estimated_usd_micros / 1000000 : (findNested(result, costKeys) || 0),
        tokensIn: (result.usage?.turn?.input_tokens ?? 0) || (findNested(result, inKeys) || 0),
        tokensOut: (result.usage?.turn?.output_tokens ?? 0) || (findNested(result, outKeys) || 0),
        raw: stdout
      };
    } catch {
      return { ok: false, finalText: 'Failed to parse JSON output', raw: stdout };
    }
  } catch (error: any) {
    return {
      ok: false,
      finalText: error.message || 'Unknown error',
      raw: error.stdout || error.stderr || ''
    };
  }
}
