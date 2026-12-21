import { describe, it } from 'node:test';
import { strictEqual, ok } from 'node:assert';
import { runNight, NightDeps } from '../src/workflow.js';
import { SonarIssue } from '../src/sonar.js';
import { readLedger } from '../src/ledger.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('workflow', () => {
  it('runNight completes and populates ledger', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'nightledger-test-'));
    let fetchCalls = 0;
    const calls: string[] = [];
    const execFn: NightDeps['execFn'] = async (cmd, args) => {
      const full = [cmd, ...args].join(' ');
      calls.push(full);
      if (full.startsWith('gh pr list')) return { stdout: '[]', stderr: '' };
      if (full.includes('diff') && full.includes('--numstat')) return { stdout: '1\t1\tsrc/app.ts', stderr: '' };
      if (full.startsWith('gh pr create')) return { stdout: 'https://example.test/pr/1', stderr: '' };
      return { stdout: '', stderr: '' };
    };
    const sleeps: number[] = [];
    const sleepFn = async (ms: number) => { sleeps.push(ms); };
    const deps: NightDeps = {
      projectKey: 'test-proj',
      targetDir: '/tmp',
      runDir,
      fetchIssues: async () => {
        fetchCalls++;
        return [
          { key: '1', message: 'unreachable code', component: 'proj:src/app.ts', rule: 'R1', severity: 'MAJOR', type: 'CODE' },
          { key: '2', message: 'not all the same', component: 'proj:src/app.ts', rule: 'R2', severity: 'MAJOR', type: 'CODE' },
          { key: '3', message: 'unknown', component: 'proj:src/app.ts', rule: 'R3', severity: 'MAJOR', type: 'CODE' },
        ] as SonarIssue[];
      },
      runFix: async () => ({ ok: true, finalText: 'fixed', raw: '', costUsd: 0, tokensIn: 0, tokensOut: 0 }),
      execFn,
      sleepFn
    };

    await runNight({ ...deps, threadId: 't1' });
    const ledger = readLedger(runDir);
    ok(ledger.some(e => e.event === 'fix-refused' && e.issueKey === '2'));
    ok(ledger.some(e => e.event === 'fix-verified' && e.issueKey === '1'));
    ok(ledger.some(e => e.event === 'pr-opened' && e.issueKey === '1'));
    
    // Check call order
    const checkoutMainIdx = calls.indexOf('git checkout main');
    const checkoutBIdx = calls.findIndex(c => c.startsWith('git checkout -B nightledger/sonar-'));
    const npmTestIdx = calls.indexOf('npm test');
    const gitPushIdx = calls.findIndex(c => c.startsWith('git push -u origin nightledger/sonar-'));
    const ghPrCreateIdx = calls.findIndex(c => c.startsWith('gh pr create'));
    
    ok(checkoutMainIdx !== -1 && checkoutBIdx !== -1 && checkoutMainIdx < checkoutBIdx, 'checkout main before -B');
    ok(npmTestIdx !== -1 && gitPushIdx !== -1 && npmTestIdx < gitPushIdx, 'npm test before push');
    ok(gitPushIdx !== -1 && ghPrCreateIdx !== -1 && gitPushIdx < ghPrCreateIdx, 'push before pr create');
    
    rmSync(runDir, { recursive: true });
  });

  it('handles breakpoints and resumes without re-fetching', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'nightledger-test-'));
    let fetchCalls = 0;
    const execFn: NightDeps['execFn'] = async (cmd, args) => ({ stdout: '', stderr: '' });
    const sleepFn = async (ms: number) => {};
    const deps: NightDeps = {
      projectKey: 'test-proj',
      targetDir: '/tmp',
      runDir,
      fetchIssues: async () => {
        fetchCalls++;
        return [{ key: '1', message: 'unreachable code', component: 'proj:src/app.ts', rule: 'R1', severity: 'MAJOR', type: 'CODE' }] as SonarIssue[];
      },
      runFix: async () => ({ ok: true, finalText: 'fixed', raw: '', costUsd: 0, tokensIn: 0, tokensOut: 0 }),
      execFn,
      sleepFn
    };

    const res1 = await runNight({ ...deps, threadId: 't2', breakpoints: { after: ['scout'] } });
    strictEqual(fetchCalls, 1);
    
    await runNight({ ...deps, threadId: 't2' });
    strictEqual(fetchCalls, 1); // Should not have increased
    rmSync(runDir, { recursive: true });
  });
});
