import type { LedgerEntry } from './ledger.js';
import { readLedger, summarize } from './ledger.js';
import { appendFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function renderMorningReport(entries: LedgerEntry[], opts?: { projectKey?: string }): string {
  const sorted = [...entries].sort((a, b) => a.ts.localeCompare(b.ts));
  const summary = summarize(sorted);
  
  const escape = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  
  const verified = sorted.filter(e => e.event === 'fix-verified');
  const opened = sorted.filter(e => e.event === 'pr-opened');
  const refused = sorted.filter(e => e.event === 'fix-refused');
  const parked = sorted.filter(e => e.event === 'issue-parked');
  const attempted = sorted.filter(e => e.event === 'fix-attempted');
  
  const failed = attempted.filter(a => !verified.some(v => v.issueKey === a.issueKey));

  const lines = [
    '# NightLedger morning report',
    `${summary.counts.verified || 0} verified, ${summary.counts.refused || 0} refused, ${summary.counts.parked || 0} parked, ${summary.counts.failed || 0} failed. Total cost: ${summary.totalCostUsd.toFixed(4)} USD. ${summary.startedAt ? `Started: ${summary.startedAt}, ` : ''}${summary.finishedAt ? `Finished: ${summary.finishedAt}` : ''}`,
    '',
    '## Done (workflow-verified)',
    ...verified.map(e => `- ${e.issueKey}: ${escape(e.detail)}`),
    ...opened.map(e => `- PR opened${e.branch ? ` in ${e.branch}` : ''}`),
    ...(verified.length === 0 && opened.length === 0 ? ['None'] : []),
    '',
    '## Refused on purpose',
    ...refused.map(e => `- ${e.issueKey}: ${escape(e.detail)}`),
    ...(refused.length === 0 ? ['None'] : []),
    '',
    '## Needs you',
    ...parked.map(e => `- ${e.issueKey}: ${escape(e.detail)}`),
    ...(parked.length === 0 ? ['None'] : []),
    '',
    '## Failed honestly',
    ...failed.map(e => `- ${e.issueKey}: ${escape(e.detail)}`),
    ...(failed.length === 0 ? ['None'] : []),
    '',
    'The ledger is the source of truth and rollback is closing the draft PR and deleting its branch.'
  ];

  return lines.join('\n');
}

export function writeMorningReport(runDir: string, opts?: { projectKey?: string }): string {
  const entries = readLedger(runDir);
  const report = renderMorningReport(entries, opts);
  const outputPath = join(runDir, 'MORNING_REPORT.md');
  import('node:fs/promises').then(fs => fs.writeFile(outputPath, report));
  return outputPath;
}
