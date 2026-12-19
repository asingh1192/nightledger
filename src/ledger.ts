import { appendFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export type LedgerEvent =
  | 'run-started'
  | 'heartbeat'
  | 'issue-classified'
  | 'fix-attempted'
  | 'fix-verified'
  | 'fix-refused'
  | 'issue-parked'
  | 'pr-opened'
  | 'run-finished';

export interface LedgerEntry {
  ts: string;
  event: LedgerEvent;
  issueKey?: string;
  family?: string;
  verdict?: string;
  branch?: string;
  detail: string;
  costUsd?: number;
  tokensIn?: number;
  tokensOut?: number;
}

export function ledgerPath(runDir: string): string {
  return join(runDir, 'ledger.jsonl');
}

export function appendEntry(
  runDir: string,
  entry: Omit<LedgerEntry, 'ts'> & { ts?: string }
): LedgerEntry {
  if (!existsSync(runDir)) {
    mkdirSync(runDir, { recursive: true });
  }

  const finalEntry: LedgerEntry = {
    ...entry,
    ts: entry.ts || new Date().toISOString(),
  };

  // Redact secrets
  const patterns = [
    // (a) token, api key, apikey, password, or secret
    /(api\s*key|apikey|token|password|secret)(\s*[:=]\s*)[^\s]+/gi,
    // (b) sk- followed by 10 or more alphanumeric characters
    /sk-[a-zA-Z0-9]{10,}/gi,
    // (c) long hex or base64 strings of 32 or more characters
    /[a-fA-F0-9+/]{32,}/g,
  ];

  for (const pattern of patterns) {
    finalEntry.detail = finalEntry.detail.replace(pattern, (match, p1) => {
      return p1 ? `${p1}[REDACTED]` : '[REDACTED]';
    });
  }

  const line = JSON.stringify(finalEntry) + '\n';
  appendFileSync(ledgerPath(runDir), line);

  return finalEntry;
}

export function readLedger(runDir: string): LedgerEntry[] {
  const path = ledgerPath(runDir);
  if (!existsSync(path)) {
    return [];
  }

  const content = readFileSync(path, 'utf8');
  return content
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line));
}

export function summarize(entries: LedgerEntry[]): {
  totalCostUsd: number;
  counts: Record<string, number>;
  startedAt?: string;
  finishedAt?: string;
} {
  const counts: Record<string, number> = {};
  let totalCostUsd = 0;

  for (const entry of entries) {
    counts[entry.event] = (counts[entry.event] || 0) + 1;
    if (entry.costUsd) {
      totalCostUsd += entry.costUsd;
    }
  }

  return {
    totalCostUsd,
    counts,
  };
}
