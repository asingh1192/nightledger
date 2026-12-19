import * as assert from 'node:assert';
import { describe, it } from 'node:test';
import { classifyIssue } from '../src/policy.js';

describe('policy.ts', () => {
  it('classifies sensitive paths as PARK', () => {
    const issue = { message: 'some issue', component: 'src/auth/login.ts' };
    const result = classifyIssue(issue);
    assert.strictEqual(result.verdict, 'PARK');
    assert.strictEqual(result.family, 'sensitive-path');
  });

  it('classifies REFUSE families correctly', () => {
    assert.strictEqual(classifyIssue({ message: 'conditional structure blocks not all the same' }).family, 'identical-branches');
    assert.strictEqual(classifyIssue({ message: 'always return the same value' }).family, 'always-same-return');
    assert.strictEqual(classifyIssue({ message: 'Invalid typeof comparison' }).family, 'invalid-typeof');
    assert.strictEqual(classifyIssue({ message: 'Prefer Number.isNaN over isNaN' }).family, 'global-isnan-coercion');
  });

  it('classifies real-world Sonar messages correctly', () => {
    assert.strictEqual(classifyIssue({ message: 'Prefer `Number.NaN` over `NaN`' }).family, 'number-nan');
    assert.strictEqual(classifyIssue({ message: 'Prefer `Number.isNaN` over `isNaN`' }).family, 'global-isnan-coercion');
    assert.strictEqual(classifyIssue({ message: "Use 'Number.isNaN()' to check for NaN value" }).family, 'nan-check');
  });

  it('classifies SAFE families correctly', () => {
    assert.strictEqual(classifyIssue({ message: 'Unreachable code' }).family, 'unreachable-code');
    assert.strictEqual(classifyIssue({ message: 'is assigned to itself' }).family, 'self-assignment');
    assert.strictEqual(classifyIssue({ message: 'Use Number.isNaN() to check' }).family, 'nan-check');
    assert.strictEqual(classifyIssue({ message: 'Use the isNaN function to compare with NaN' }).family, 'nan-compare');
    assert.strictEqual(classifyIssue({ message: 'Prefer Number.NaN over NaN' }).family, 'number-nan');
    assert.strictEqual(classifyIssue({ message: 'Duplicate name' }).family, 'duplicate-key');
    assert.strictEqual(classifyIssue({ message: 'condition is covered by' }).family, 'duplicate-condition');
    assert.strictEqual(classifyIssue({ message: 'identical sub-expressions' }).family, 'identical-operands');
    assert.strictEqual(classifyIssue({ message: 'Expected an assignment or function call' }).family, 'unused-expression');
    assert.strictEqual(classifyIssue({ message: 'case duplicates' }).family, 'duplicate-case');
  });

  it('classifies unknown rules as PARK', () => {
    const result = classifyIssue({ message: 'some random weird issue' });
    assert.strictEqual(result.verdict, 'PARK');
    assert.strictEqual(result.family, 'unknown-rule');
  });
});
