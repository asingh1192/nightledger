import { test } from 'node:test';
import assert from 'node:assert';
import { renderMorningReport } from '../src/report.js';
import type { LedgerEntry } from '../src/ledger.js';

test('renderMorningReport handles empty ledger', () => {
  const report = renderMorningReport([]);
  assert.ok(report.includes('0 verified'));
  assert.ok(report.includes('None'));
});

test('renderMorningReport renders sections correctly', () => {
  const entries: LedgerEntry[] = [
    { ts: '2023-01-01T00:00:00Z', event: 'fix-verified', issueKey: 'ISSUE-1', detail: 'Fixed it', costUsd: 0.12345 },
    { ts: '2023-01-01T00:00:01Z', event: 'fix-refused', issueKey: 'ISSUE-2', detail: 'No', costUsd: 0.0001 },
    { ts: '2023-01-01T00:00:02Z', event: 'issue-parked', issueKey: 'ISSUE-3', detail: 'Wait', costUsd: 0.0001 },
    { ts: '2023-01-01T00:00:03Z', event: 'fix-attempted', issueKey: 'ISSUE-4', detail: 'Tried', costUsd: 0.0001 },
  ];
  const report = renderMorningReport(entries);
  assert.ok(report.includes('ISSUE-1: Fixed it'));
  assert.ok(report.includes('ISSUE-2: No'));
  assert.ok(report.includes('ISSUE-3: Wait'));
  assert.ok(report.includes('ISSUE-4: Tried'));
});

test('renderMorningReport renders correct counts', () => {
  const entries: LedgerEntry[] = [
    { ts: '2023-01-01T00:00:00Z', event: 'fix-verified', issueKey: 'ISSUE-1', detail: 'Fixed it', costUsd: 0.1 },
    { ts: '2023-01-01T00:00:01Z', event: 'fix-refused', issueKey: 'ISSUE-2', detail: 'No', costUsd: 0.1 },
    { ts: '2023-01-01T00:00:02Z', event: 'issue-parked', issueKey: 'ISSUE-3', detail: 'Wait', costUsd: 0.1 },
    { ts: '2023-01-01T00:00:03Z', event: 'fix-attempted', issueKey: 'ISSUE-4', detail: 'Tried', costUsd: 0.1 },
    { ts: '2023-01-01T00:00:04Z', event: 'fix-attempted', issueKey: 'ISSUE-5', detail: 'Tried', costUsd: 0.1 },
  ];
  const report = renderMorningReport(entries);
  assert.ok(report.includes('1 verified, 1 refused, 1 parked, 2 failed'), 'Should match counts');
});

test('renderMorningReport escapes pipes and newlines', () => {
    const entries: LedgerEntry[] = [
        { ts: '2023-01-01T00:00:00Z', event: 'fix-verified', issueKey: 'ISSUE-1', detail: 'A | B\nC' }
    ];
    const report = renderMorningReport(entries);
    assert.ok(report.includes('A \\| B C'));
});
