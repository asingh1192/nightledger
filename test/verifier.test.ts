import { describe, it } from 'node:test';
import { verifyFix } from '../src/verifier.js';
import type { ExecFn } from '../src/tirion.js';
import assert from 'node:assert';

const fakeExec = (diff: string, testsPass = true): ExecFn => async (cmd, args) => {
  if (cmd === 'git' && args.includes('diff')) return { stdout: diff, stderr: '' };
  if (cmd === 'npm' && args.includes('test') && !testsPass) throw new Error('Test failed');
  return { stdout: '', stderr: '' };
};

describe('verifyFix', () => {
  it('should return ok: true when tests pass and caps are respected', async () => {
    const proof = await verifyFix({ cwd: '.', execFn: fakeExec('1\t1\tsrc/app.ts\n') });
    assert.strictEqual(proof.ok, true);
    assert.strictEqual(proof.testsPassed, true);
  });

  it('should return ok: false when tests fail', async () => {
    const proof = await verifyFix({ cwd: '.', execFn: fakeExec('1\t1\tsrc/app.ts\n', false) });
    assert.strictEqual(proof.ok, false);
    assert.strictEqual(proof.testsPassed, false);
    assert.ok(proof.reasons.includes('Tests failed'));
  });

  it('should return ok: false when test files are changed', async () => {
    const proof = await verifyFix({ cwd: '.', execFn: fakeExec('1\t1\ttest/test.test.ts\n') });
    assert.strictEqual(proof.ok, false);
    assert.ok(proof.reasons.includes('Test file edited: test/test.test.ts'));
  });

  it('rejects when flagged file not changed', async () => {
    const proof = await verifyFix({ cwd: '.', execFn: fakeExec('1\t1\tsrc/other.ts\n'), expectedFile: 'src/app.ts' });
    assert.strictEqual(proof.ok, false);
    assert.ok(proof.reasons.some(r => r.includes('Flagged file not changed')));
  });

  it('should return ok: false when no files changed', async () => {
    const proof = await verifyFix({ cwd: '.', execFn: fakeExec('') });
    assert.strictEqual(proof.ok, false);
    assert.ok(proof.reasons.includes('No files changed'));
  });
});
