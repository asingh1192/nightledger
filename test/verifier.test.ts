import { describe, it } from 'node:test';
import { verifyFix } from '../src/verifier.js';
import type { ExecFn } from '../src/tirion.js';
import assert from 'node:assert';

describe('verifyFix', () => {
  it('should return ok: true when tests pass and caps are respected', async () => {
    const fakeExecFn: ExecFn = async (cmd, args, opts) => {
      if (cmd === 'git' && args.includes('diff')) {
        return { stdout: '1\t1\tsrc/app.ts\n', stderr: '' };
      }
      if (cmd === 'npm' && args.includes('test')) {
        return { stdout: '', stderr: '' };
      }
      return { stdout: '', stderr: '' };
    };

    const proof = await verifyFix({ cwd: '.', execFn: fakeExecFn });
    assert.strictEqual(proof.ok, true);
    assert.strictEqual(proof.testsPassed, true);
  });

  it('should return ok: false when tests fail', async () => {
    const fakeExecFn: ExecFn = async (cmd, args, opts) => {
      if (cmd === 'git' && args.includes('diff')) {
        return { stdout: '1\t1\tsrc/app.ts\n', stderr: '' };
      }
      if (cmd === 'npm' && args.includes('test')) {
        throw new Error('Test failed');
      }
      return { stdout: '', stderr: '' };
    };

    const proof = await verifyFix({ cwd: '.', execFn: fakeExecFn });
    assert.strictEqual(proof.ok, false);
    assert.strictEqual(proof.testsPassed, false);
    assert.ok(proof.reasons.includes('Tests failed'));
  });

  it('should return ok: false when test files are changed', async () => {
    const fakeExecFn: ExecFn = async (cmd, args, opts) => {
      if (cmd === 'git' && args.includes('diff')) {
        return { stdout: '1\t1\ttest/test.test.ts\n', stderr: '' };
      }
      if (cmd === 'npm' && args.includes('test')) {
        return { stdout: '', stderr: '' };
      }
      return { stdout: '', stderr: '' };
    };

    const proof = await verifyFix({ cwd: '.', execFn: fakeExecFn });
    assert.strictEqual(proof.ok, false);
    assert.ok(proof.reasons.includes('Test file edited: test/test.test.ts'));
  });

  it('should return ok: false when no files changed', async () => {
    const fakeExecFn: ExecFn = async (cmd, args, opts) => {
      if (cmd === 'git' && args.includes('diff')) {
        return { stdout: '', stderr: '' };
      }
      if (cmd === 'npm' && args.includes('test')) {
        return { stdout: '', stderr: '' };
      }
      return { stdout: '', stderr: '' };
    };

    const proof = await verifyFix({ cwd: '.', execFn: fakeExecFn });
    assert.strictEqual(proof.ok, false);
    assert.ok(proof.reasons.includes('No files changed'));
  });
});
