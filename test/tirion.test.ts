import test from 'node:test';
import assert from 'node:assert';
import { buildFixPrompt, runTirionFix, type ExecFn, findNested } from '../src/tirion.js';
import type { SonarIssue } from '../src/sonar.js';

test('buildFixPrompt includes required fields', () => {
  const issue: SonarIssue = {
    key: 'issue-1',
    rule: 'rule-1',
    severity: 'MINOR',
    component: 'module:src/file.ts',
    line: 10,
    message: 'some message',
    type: 'CODE_SMELL'
  };
  const prompt = buildFixPrompt(issue);
  assert.ok(prompt.includes('src/file.ts'));
  assert.ok(prompt.includes('10'));
  assert.ok(prompt.includes('some message'));
  assert.ok(prompt.includes('rule-1'));
  assert.ok(prompt.includes('do not edit, delete, or weaken any test'));
});

test('runTirionFix calls execFn with correct arguments', async () => {
  let calledCmd = '';
  let calledArgs: string[] = [];
  const fakeExec: ExecFn = async (cmd, args) => {
    calledCmd = cmd;
    calledArgs = args;
    return { stdout: JSON.stringify({ status: 'success', final_text: 'fixed' }), stderr: '' };
  };

  const issue: SonarIssue = {
    key: 'i1', rule: 'r1', severity: 'M', component: 'c', message: 'm', type: 't'
  };

  const result = await runTirionFix({ cwd: '/tmp', issue, execFn: fakeExec });
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.finalText, 'fixed');
  assert.strictEqual(calledCmd, 'tirion');
  assert.ok(calledArgs.includes('--access'));
  assert.ok(calledArgs.includes('workspace'));
  assert.ok(calledArgs.includes('--prompt-permission-mode'));
  assert.ok(calledArgs.includes('allow-and-record'));
  assert.ok(calledArgs.includes('--format'));
  assert.ok(calledArgs.includes('result-json'));
});

test('runTirionFix handles exec rejection', async () => {
  const fakeExec: ExecFn = async () => {
    throw new Error('failed');
  };

  const issue: SonarIssue = {
    key: 'i1', rule: 'r1', severity: 'M', component: 'c', message: 'm', type: 't'
  };

  const result = await runTirionFix({ cwd: '/tmp', issue, execFn: fakeExec });
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.finalText, 'failed');
});

test('findNested finds values at different depths', () => {
  const usage = {
    usage: {
      prompt_tokens: 100,
      completion_tokens: 50
    },
    cost_usd: 0.01
  };
  assert.strictEqual(findNested(usage, ['prompt_tokens']), 100);
  assert.strictEqual(findNested(usage, ['completion_tokens']), 50);
  assert.strictEqual(findNested(usage, ['cost_usd']), 0.01);
  assert.strictEqual(findNested(usage, ['nonexistent']), undefined);
});

test('runTirionFix parses usage from Tirion result-json', async () => {
  const fakeExec: ExecFn = async () => {
    return {
      stdout: JSON.stringify({
        status: 'success',
        usage: {
          turn: {
            input_tokens: 100,
            output_tokens: 200,
            estimated_usd_micros: 19418
          }
        }
      }),
      stderr: ''
    };
  };

  const issue: SonarIssue = {
    key: 'i1', rule: 'r1', severity: 'M', component: 'c', message: 'm', type: 't'
  };

  const result = await runTirionFix({ cwd: '/tmp', issue, execFn: fakeExec });
  assert.strictEqual(result.tokensIn, 100);
  assert.strictEqual(result.tokensOut, 200);
  assert.strictEqual(result.costUsd, 0.019418);
});
