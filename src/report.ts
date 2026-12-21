import { writeFileSync } from 'node:fs';
import type { LedgerEntry } from './ledger.js';
import { readLedger, summarize } from './ledger.js';
import { appendFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function renderMorningReport(entries: LedgerEntry[], opts?: { projectKey?: string }): string {
  const sorted = [...entries].sort((a, b) => a.ts.localeCompare(b.ts));
  const summary = summarize(sorted);
  
  const escape = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  
  const dedupe = (list: LedgerEntry[]) => [...new Map(list.map(e => [e.issueKey ?? e.detail, e])).values()];
  const verified = dedupe(sorted.filter(e => e.event === 'fix-verified'));
  const opened = dedupe(sorted.filter(e => e.event === 'pr-opened'));
  const refused = dedupe(sorted.filter(e => e.event === 'fix-refused'));
  const parkedAll = dedupe(sorted.filter(e => e.event === 'issue-parked'));
  const parked = parkedAll.filter(e => !e.detail.startsWith('Already has PR'));
  const prByKey = new Map(opened.map(e => [e.issueKey, e.detail]));
  const attempted = dedupe(sorted.filter(e => e.event === 'fix-attempted'));
  
  const failed = attempted.filter(a => !verified.some(v => v.issueKey === a.issueKey));

  const lines = [
    '# NightLedger morning report',
    `${verified.length} verified, ${refused.length} refused, ${parkedAll.length} parked, ${failed.length} failed. Total cost: ${summary.totalCostUsd.toFixed(4)} USD. ${summary.startedAt ? `Started: ${summary.startedAt}, ` : ''}${summary.finishedAt ? `Finished: ${summary.finishedAt}` : ''}`,
    '',
    '## Done (workflow-verified)',
    ...verified.map(e => `- ${escape(e.detail)}${prByKey.get(e.issueKey) ? ` — ${prByKey.get(e.issueKey)}` : ''}`),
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
  writeFileSync(outputPath, report);
  return outputPath;
}
