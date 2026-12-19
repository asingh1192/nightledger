import { test } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendEntry, readLedger, summarize } from '../src/ledger.ts';

test('ledger audit log', async (t) => {
  const tempDir = mkdtempSync(join(tmpdir(), 'ledger-test-'));

  try {
    await t.test('append and read back', () => {
      const e1 = appendEntry(tempDir, { event: 'run-started', detail: 'Started' });
      const e2 = appendEntry(tempDir, { event: 'run-finished', detail: 'Finished' });

      const entries = readLedger(tempDir);
      assert.strictEqual(entries.length, 2);
      assert.strictEqual(entries[0].event, 'run-started');
      assert.strictEqual(entries[1].event, 'run-finished');
    });

    await t.test('redaction', () => {
      const detail = 'Using token sk-12345678901234567890';
      const entry = appendEntry(tempDir, { event: 'heartbeat', detail });
      assert.ok(entry.detail.includes('[REDACTED]'), `Detail was: ${entry.detail}`);
      assert.ok(!entry.detail.includes('sk-'), `Detail was: ${entry.detail}`);
    });

    await t.test('read non-existent', () => {
      const entries = readLedger(join(tempDir, 'non-existent'));
      assert.deepStrictEqual(entries, []);
    });

    await t.test('summarize', () => {
      appendEntry(tempDir, { event: 'fix-attempted', detail: 'A', costUsd: 1.0 });
      appendEntry(tempDir, { event: 'fix-refused', detail: 'B', costUsd: 0.5 });
      
      const entries = readLedger(tempDir);
      const summary = summarize(entries);
      assert.strictEqual(summary.totalCostUsd, 1.5);
      assert.strictEqual(summary.counts['fix-attempted'], 1);
      assert.strictEqual(summary.counts['fix-refused'], 1);
    });
  } finally {
    rmSync(tempDir, { recursive: true });
  }
});
