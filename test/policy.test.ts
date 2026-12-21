import * as assert from 'node:assert';
import { describe, it } from 'node:test';
import { classifyIssue } from '../src/policy.js';

const familyOf = (message: string) => classifyIssue({ message }).family;

describe('policy.ts', () => {
  it('classifies sensitive paths as PARK', () => {
    const result = classifyIssue({ message: 'some issue', component: 'src/auth/login.ts' });
    assert.strictEqual(result.verdict, 'PARK');
    assert.strictEqual(result.family, 'sensitive-path');
  });

  it('classifies REFUSE families correctly', () => {
    assert.strictEqual(familyOf('conditional structure blocks not all the same'), 'identical-branches');
    assert.strictEqual(familyOf('always return the same value'), 'always-same-return');
    assert.strictEqual(familyOf('Invalid typeof comparison'), 'invalid-typeof');
    assert.strictEqual(familyOf('Prefer Number.isNaN over isNaN'), 'global-isnan-coercion');
  });

  it('classifies real-world Sonar messages correctly', () => {
    assert.strictEqual(familyOf('Prefer `Number.NaN` over `NaN`'), 'number-nan');
    assert.strictEqual(familyOf('Prefer `Number.isNaN` over `isNaN`'), 'global-isnan-coercion');
    assert.strictEqual(familyOf("Use 'Number.isNaN()' to check for NaN value"), 'nan-check');
  });

  it('classifies SAFE families correctly', () => {
    const cases: [string, string][] = [
      ['Unreachable code', 'unreachable-code'],
      ['is assigned to itself', 'self-assignment'],
      ['Use Number.isNaN() to check', 'nan-check'],
      ['Use the isNaN function to compare with NaN', 'nan-compare'],
      ['Prefer Number.NaN over NaN', 'number-nan'],
      ['Duplicate name', 'duplicate-key'],
      ['condition is covered by', 'duplicate-condition'],
      ['identical sub-expressions', 'identical-operands'],
      ['Expected an assignment or function call', 'unused-expression'],
    ];
    for (const [message, family] of cases) assert.strictEqual(familyOf(message), family);
  });

  it('refuses duplicate-case: intent unknown', () => {
    const r = classifyIssue({ message: 'This case duplicates the one on line 1' });
    assert.strictEqual(r.verdict, 'REFUSE');
    assert.strictEqual(r.family, 'duplicate-case');
  });

  it('classifies unknown rules as PARK', () => {
    const result = classifyIssue({ message: 'some random weird issue' });
    assert.strictEqual(result.verdict, 'PARK');
    assert.strictEqual(result.family, 'unknown-rule');
  });
});
