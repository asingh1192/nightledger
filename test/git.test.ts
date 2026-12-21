import { test } from 'node:test';
import assert from 'node:assert';
import { branchNameForIssue, diffStats, withinCaps, findOpenPr, createDraftPr } from '../src/git.js';
import type { ExecFn } from '../src/tirion.js';

test('branchNameForIssue is deterministic', () => {
  const branch = branchNameForIssue('ABC-123');
  assert.ok(branch.startsWith('nightledger/sonar-'));
  assert.strictEqual(branch.length, 'nightledger/sonar-'.length + 12);
});

test('diffStats parses numstat', async () => {
  const fakeExec: ExecFn = async () => ({
    stdout: '10\t5\tsrc/a.ts\n-\t-\tsrc/b.ts\n',
    stderr: ''
  });
  const stats = await diffStats('/tmp', 'HEAD', fakeExec);
  assert.deepStrictEqual(stats.files, ['src/a.ts', 'src/b.ts']);
  assert.strictEqual(stats.totalLines, 15);
});

test('withinCaps enforces limits', () => {
  assert.ok(withinCaps({ files: ['src/a.ts'], totalLines: 10 }).ok);
  assert.ok(!withinCaps({ files: ['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts'], totalLines: 10 }).ok);
  assert.ok(!withinCaps({ files: ['src/a.ts'], totalLines: 200 }).ok);
  assert.ok(!withinCaps({ files: ['test/a.test.ts'], totalLines: 10 }).ok);
  assert.ok(!withinCaps({ files: ['package.json'], totalLines: 2 }).ok);
  assert.ok(!withinCaps({ files: ['package-lock.json'], totalLines: 2 }).ok);
  assert.ok(!withinCaps({ files: ['package.json'], totalLines: 2 }).ok);
  assert.ok(!withinCaps({ files: ['package-lock.json'], totalLines: 2 }).ok);
});

test('createDraftPr logic', async () => {
  let calledCreate = false;
  const fakeExec: ExecFn = async (cmd, args) => {
    if (args[0] === 'pr' && args[1] === 'list') {
      return { stdout: '[]', stderr: '' };
    }
    if (args[0] === 'pr' && args[1] === 'create') {
      calledCreate = true;
      return { stdout: 'https://github.com/org/repo/pull/1', stderr: '' };
    }
    return { stdout: '', stderr: '' };
  };

  const url = await createDraftPr('/tmp', 'branch', 'title', 'body', fakeExec);
  assert.strictEqual(url, 'https://github.com/org/repo/pull/1');
  assert.ok(calledCreate);

  const existingUrl = await createDraftPr('/tmp', 'branch', 'title', 'body', async () => ({
      stdout: '[{"url": "https://github.com/org/repo/pull/1"}]',
      stderr: ''
  }));
  assert.strictEqual(existingUrl, 'https://github.com/org/repo/pull/1');
});
