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

const SENSITIVE_PATHS = ['auth', 'session', 'crypto', 'password', 'token', 'migration', 'secret'];

// Order matters: REFUSE families first, then SAFE. First substring match wins.
const RULES: [needle: string, verdict: Verdict, family: string, reason: string][] = [
  ['not all the same', 'REFUSE', 'identical-branches', 'Conditional structures must have distinct branches.'],
  ['always return the same value', 'REFUSE', 'always-same-return', 'Functions should not always return the same value.'],
  ['invalid typeof comparison', 'REFUSE', 'invalid-typeof', 'Invalid typeof comparison detected.'],
  ['prefer number.isnan over isnan', 'REFUSE', 'global-isnan-coercion', 'Prefer Number.isNaN over global isNaN.'],
  ['case duplicates', 'REFUSE', 'duplicate-case', 'Duplicate case may intend a different value; human intent needed.'],
  ['unreachable code', 'SAFE', 'unreachable-code', 'Unreachable code is safe to remove.'],
  ['is assigned to itself', 'SAFE', 'self-assignment', 'Self-assignment is safe to ignore.'],
  ['use number.isnan() to check', 'SAFE', 'nan-check', 'Use Number.isNaN() for NaN checks.'],
  ['use the isnan function to compare with nan', 'SAFE', 'nan-compare', 'Use isNaN() to compare with NaN.'],
  ['prefer number.nan over nan', 'SAFE', 'number-nan', 'Prefer Number.NaN over global NaN.'],
  ['duplicate name', 'SAFE', 'duplicate-key', 'Duplicate names are safe to resolve.'],
  ['condition is covered by', 'SAFE', 'duplicate-condition', 'Duplicate conditions are safe to remove.'],
  ['identical sub-expressions', 'SAFE', 'identical-operands', 'Identical sub-expressions are safe to simplify.'],
  ['expected an assignment or function call', 'SAFE', 'unused-expression', 'Unused expressions are safe to remove.'],
];

export function classifyIssue(issue: SonarIssueLike): Classification {
  const component = (issue.component || '').toLowerCase();
  if (SENSITIVE_PATHS.some((path) => component.includes(path))) {
    return { verdict: 'PARK', family: 'sensitive-path', reason: 'Issues in sensitive components are parked for manual review.' };
  }
  const message = issue.message.toLowerCase().replace(/['"`]/g, '');
  for (const [needle, verdict, family, reason] of RULES) {
    if (message.includes(needle)) return { verdict, family, reason };
  }
  return { verdict: 'PARK', family: 'unknown-rule', reason: 'Unknown issues are parked, never asked about mid-run.' };
}
