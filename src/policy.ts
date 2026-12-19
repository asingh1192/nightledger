export type Verdict = 'SAFE' | 'REFUSE' | 'PARK';

export interface SonarIssueLike {
  message: string;
  component?: string;
  severity?: string;
}

export interface Classification {
  verdict: Verdict;
  family: string;
  reason: string;
}

export const CAPS = {
  maxDiffLines: 150,
  maxFilesPerFix: 3,
  maxAttemptsPerIssue: 2,
  maxFixesPerNight: 10,
  minSecondsBetweenModelCalls: 30,
};

export function classifyIssue(issue: SonarIssueLike): Classification {
  const component = issue.component || '';
  const sensitivePaths = ['auth', 'session', 'crypto', 'password', 'token', 'migration', 'secret'];

  if (sensitivePaths.some((path) => component.toLowerCase().includes(path))) {
    return {
      verdict: 'PARK',
      family: 'sensitive-path',
      reason: 'Issues in sensitive components are parked for manual review.',
    };
  }

  const message = issue.message.toLowerCase().replace(/['"`]/g, '');

  // REFUSE rules
  if (
    message.includes('conditional structure blocks not all the same') ||
    message.includes('not all the same') // Simplified match based on requirements
  ) {
    return { verdict: 'REFUSE', family: 'identical-branches', reason: 'Conditional structures must have distinct branches.' };
  }
  if (message.includes('always return the same value')) {
    return { verdict: 'REFUSE', family: 'always-same-return', reason: 'Functions should not always return the same value.' };
  }
  if (message.includes('invalid typeof comparison')) {
    return { verdict: 'REFUSE', family: 'invalid-typeof', reason: 'Invalid typeof comparison detected.' };
  }
  if (message.includes('prefer number.isnan over isnan')) {
    return { verdict: 'REFUSE', family: 'global-isnan-coercion', reason: 'Prefer Number.isNaN over global isNaN.' };
  }

  // SAFE rules
  if (message.includes('unreachable code')) {
    return { verdict: 'SAFE', family: 'unreachable-code', reason: 'Unreachable code is safe to remove.' };
  }
  if (message.includes('is assigned to itself')) {
    return { verdict: 'SAFE', family: 'self-assignment', reason: 'Self-assignment is safe to ignore.' };
  }
  if (message.includes('use number.isnan() to check')) {
    return { verdict: 'SAFE', family: 'nan-check', reason: 'Use Number.isNaN() for NaN checks.' };
  }
  if (message.includes('use the isnan function to compare with nan')) {
    return { verdict: 'SAFE', family: 'nan-compare', reason: 'Use isNaN() to compare with NaN.' };
  }
  if (message.includes('prefer number.nan over nan')) {
    return { verdict: 'SAFE', family: 'number-nan', reason: 'Prefer Number.NaN over global NaN.' };
  }
  if (message.includes('duplicate name')) {
    return { verdict: 'SAFE', family: 'duplicate-key', reason: 'Duplicate names are safe to resolve.' };
  }
  if (message.includes('condition is covered by')) {
    return { verdict: 'SAFE', family: 'duplicate-condition', reason: 'Duplicate conditions are safe to remove.' };
  }
  if (message.includes('identical sub-expressions')) {
    return { verdict: 'SAFE', family: 'identical-operands', reason: 'Identical sub-expressions are safe to simplify.' };
  }
  if (message.includes('expected an assignment or function call')) {
    return { verdict: 'SAFE', family: 'unused-expression', reason: 'Unused expressions are safe to remove.' };
  }
  if (message.includes('case duplicates')) {
    return { verdict: 'SAFE', family: 'duplicate-case', reason: 'Duplicate switch cases are safe to remove.' };
  }

  return {
    verdict: 'PARK',
    family: 'unknown-rule',
    reason: 'Unknown issues are parked, never asked about mid-run.',
  };
}
