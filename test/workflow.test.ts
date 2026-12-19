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
    const deps: NightDeps = {
      projectKey: 'test-proj',
      targetDir: '/tmp',
      runDir,
      fetchIssues: async () => {
        fetchCalls++;
        return [
          { key: '1', message: 'unreachable code', component: 'A', rule: 'R1', severity: 'MAJOR', type: 'CODE' },
          { key: '2', message: 'not all the same', component: 'A', rule: 'R2', severity: 'MAJOR', type: 'CODE' },
          { key: '3', message: 'unknown', component: 'A', rule: 'R3', severity: 'MAJOR', type: 'CODE' },
        ] as SonarIssue[];
      },
      runFix: async () => ({ ok: true, finalText: 'fixed', raw: '' }),
    };

    await runNight({ ...deps, threadId: 't1' });
    const ledger = readLedger(runDir);
    ok(ledger.some(e => e.event === 'fix-refused' && e.issueKey === '2'));
    ok(ledger.some(e => e.event === 'fix-verified' && e.issueKey === '1'));
    rmSync(runDir, { recursive: true });
  });

  it('handles breakpoints and resumes without re-fetching', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'nightledger-test-'));
    let fetchCalls = 0;
    const deps: NightDeps = {
      projectKey: 'test-proj',
      targetDir: '/tmp',
      runDir,
      fetchIssues: async () => {
        fetchCalls++;
        return [{ key: '1', message: 'unreachable code', component: 'A', rule: 'R1', severity: 'MAJOR', type: 'CODE' }] as SonarIssue[];
      },
      runFix: async () => ({ ok: true, finalText: 'fixed', raw: '' }),
    };

    const res1 = await runNight({ ...deps, threadId: 't2', breakpoints: { after: ['scout'] } });
    strictEqual(fetchCalls, 1);
    
    await runNight({ ...deps, threadId: 't2' });
    strictEqual(fetchCalls, 1); // Should not have increased
    rmSync(runDir, { recursive: true });
  });
});
