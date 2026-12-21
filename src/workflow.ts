import { writeMorningReport } from './report.js';
import {
  createOmega,
  defineWorkflow,
  inputStep,
  toolStep,
  outputStep,
  tool,
  jsonObjectSchema,
  createWorkflowCheckpointer,
  FileWorkflowRunStore,
} from '@future-agi/omega-core';
import { SonarIssue, fetchOpenIssues } from './sonar.js';
import { classifyIssue, CAPS } from './policy.js';
import { appendEntry, readLedger, summarize } from './ledger.js';
import { runTirionFix, ExecFn } from './tirion.js';
import { branchNameForIssue, findOpenPr, createDraftPr, commitAndPush, diffStats } from './git.js';
import { verifyFix } from './verifier.js';

export interface NightDeps {
  projectKey: string;
  targetDir: string;
  runDir: string;
  fetchIssues?: typeof fetchOpenIssues;
  runFix?: typeof runTirionFix;
  execFn?: ExecFn;
  maxFixes?: number;
  sleepFn?: (ms: number) => Promise<void>;
  paceMs?: number;
}

export function buildNightLedgerWorkflow(deps: NightDeps) {
  const { 
    projectKey, 
    targetDir, 
    runDir, 
    fetchIssues = fetchOpenIssues, 
    runFix = runTirionFix, 
    execFn = async (cmd, args, opts) => {
      const { execFile } = await import('node:child_process');
      const { promisify } = await import('node:util');
      return promisify(execFile)(cmd, args, { cwd: opts.cwd, timeout: opts.timeoutMs });
    },
    maxFixes = CAPS.maxFixesPerNight,
    sleepFn = async (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    paceMs = 75000
  } = deps;

  const scoutTool = tool({
    name: 'scout',
    description: 'fetch open issues and classify',
    inputSchema: jsonObjectSchema({}, { additionalProperties: true }),
    annotations: { readOnly: true, destructive: false, idempotent: true, risk: 'low', approval: { mode: 'never' } },
    async execute(_input) {
      appendEntry(runDir, { event: 'run-started', detail: 'Scouting started' });
      const issues = await fetchIssues({ projectKey });
      const safe: SonarIssue[] = [];
      let refused = 0;
      let parked = 0;

      for (const issue of issues) {
        const classification = classifyIssue(issue);
        appendEntry(runDir, {
          event: 'issue-classified',
          issueKey: issue.key,
          family: classification.family,
          verdict: classification.verdict,
          detail: `${issue.component?.split(':').pop()} — ${classification.reason}`,
        });

        if (classification.verdict === 'SAFE') {
          safe.push(issue);
        } else if (classification.verdict === 'REFUSE') {
          refused++;
          appendEntry(runDir, { event: 'fix-refused', issueKey: issue.key, detail: `${issue.component?.split(':').pop()} — ${classification.reason}` });
        } else {
          parked++;
          appendEntry(runDir, { event: 'issue-parked', issueKey: issue.key, detail: `${issue.component?.split(':').pop()} — ${classification.reason}` });
        }
      }
      return {
        safe: safe as any,
        refused,
        parked,
        total: issues.length,
      };
    },
  });

  const fixerTool = tool({
    name: 'fixer',
    description: 'fix safe issues',
    inputSchema: jsonObjectSchema({}, { additionalProperties: true }),
    annotations: { readOnly: false, destructive: false, idempotent: true, risk: 'medium', approval: { mode: 'never' } },
    async execute(input) {
      const prev = (input.content ?? (input as unknown)) as { safe: SonarIssue[]; refused: number; parked: number; total: number };
      const limit = prev.safe.length;
      const attempted: { issue: SonarIssue; branch: string; family: string }[] = [];
      let calls = 0;

      for (let i = 0; i < limit && calls < maxFixes; i++) {
        if (calls > 0) await sleepFn(paceMs);
        const issue = prev.safe[i];
        const branch = branchNameForIssue(issue.key);
        
        const priorFailures = readLedger(runDir).filter(e => e.issueKey === issue.key && e.detail?.startsWith('Verification failed')).length;
        if (priorFailures >= CAPS.maxAttemptsPerIssue) {
          appendEntry(runDir, { event: 'issue-parked', issueKey: issue.key, detail: 'Attempt cap reached after verification failures' });
          continue;
        }
        const existingPr = await findOpenPr(targetDir, branch, execFn);
        if (existingPr) {
          appendEntry(runDir, { event: 'issue-parked', issueKey: issue.key, detail: 'Already has PR: ' + existingPr });
          continue;
        }

        await execFn('git', ['checkout', 'main'], { cwd: targetDir, timeoutMs: 30000 });
        await execFn('git', ['checkout', '-B', branch], { cwd: targetDir, timeoutMs: 30000 });
        
        calls++;
        const res = await runFix({ cwd: targetDir, issue, execFn });
        
        appendEntry(runDir, {
          event: 'fix-attempted',
          issueKey: issue.key,
          family: classifyIssue(issue).family,
          costUsd: res.costUsd,
          tokensIn: res.tokensIn,
          tokensOut: res.tokensOut,
          detail: `ok:${res.ok} ${res.finalText}`,
        });

        if (res.ok) {
          let stats = await diffStats(targetDir, 'HEAD', execFn);
          const committedByTirion = stats.files.length === 0;
          if (committedByTirion) stats = await diffStats(targetDir, 'main', execFn);
          if (stats.files.length === 0) {
            appendEntry(runDir, { event: 'issue-parked', issueKey: issue.key, detail: 'no-change' });
            await execFn('git', ['checkout', 'main'], { cwd: targetDir, timeoutMs: 30000 });
            await execFn('git', ['branch', '-D', branch], { cwd: targetDir, timeoutMs: 30000 });
            continue;
          }
          if (!committedByTirion) {
            await execFn('git', ['add', '-A'], { cwd: targetDir, timeoutMs: 30000 });
            await execFn('git', ['commit', '-m', `fix(sonar): ${classifyIssue(issue).family}`], { cwd: targetDir, timeoutMs: 30000 });
          }
          await execFn('git', ['checkout', 'main'], { cwd: targetDir, timeoutMs: 30000 });
          attempted.push({ issue, branch, family: classifyIssue(issue).family });
        } else {
          // Cleanup
          await execFn('git', ['checkout', '--', '.'], { cwd: targetDir, timeoutMs: 30000 });
          await execFn('git', ['clean', '-fd'], { cwd: targetDir, timeoutMs: 30000 });
          await execFn('git', ['checkout', 'main'], { cwd: targetDir, timeoutMs: 30000 });
          await execFn('git', ['branch', '-D', branch], { cwd: targetDir, timeoutMs: 30000 });
                  }
      }
      await execFn('git', ['checkout', 'main'], { cwd: targetDir, timeoutMs: 30000 });
      return { attempted, refused: prev.refused, parked: prev.parked } as any;
    },
  });

  const verifierTool = tool({
    name: 'verifier',
    description: 'verify fixes',
    inputSchema: jsonObjectSchema({}, { additionalProperties: true }),
    annotations: { readOnly: true, destructive: false, idempotent: true, risk: 'low', approval: { mode: 'never' } },
    async execute(input) {
      const prev = (input.content ?? input) as unknown as { attempted: { issue: SonarIssue; branch: string; family: string }[]; refused: number; parked: number };
      let verified = 0;
      let failed = 0;

      for (const att of prev.attempted) {
        await execFn('git', ['checkout', att.branch], { cwd: targetDir, timeoutMs: 30000 });
        const proof = await verifyFix({ cwd: targetDir, testCommand: ['npm', 'test'], baseRef: 'main', execFn, expectedFile: att.issue.component?.split(':').pop() });

        if (proof.ok) {
          verified++;
          appendEntry(runDir, { event: 'fix-verified', issueKey: att.issue.key, family: att.family, detail: `${att.issue.component?.split(':').pop()} (${att.family}) verified: tests pass, caps ok, flagged file changed` });
          
          await execFn('git', ['push', '-u', 'origin', att.branch], { cwd: targetDir, timeoutMs: 30000 });
          const prUrl = await createDraftPr(targetDir, att.branch, `Fix sonar issue: ${att.issue.key}`, `Sonar key: ${att.issue.key}\nRule: ${att.issue.rule}\nMessage: ${att.issue.message}\nProof: ${JSON.stringify(proof)}`, execFn);
          appendEntry(runDir, { event: 'pr-opened', issueKey: att.issue.key, detail: prUrl });
        } else {
          failed++;
          appendEntry(runDir, { event: 'fix-attempted', issueKey: att.issue.key, detail: 'Verification failed: ' + proof.reasons.join(', ') });
          await execFn('git', ['checkout', 'main'], { cwd: targetDir, timeoutMs: 30000 });
          try {
            await execFn('git', ['branch', '-D', att.branch], { cwd: targetDir, timeoutMs: 30000 });
          } catch {}
        }
      }
      await execFn('git', ['checkout', 'main'], { cwd: targetDir, timeoutMs: 30000 });
      return { verified, failed, refused: prev.refused, parked: prev.parked };
    },
  });

  const reporterTool = tool({
    name: 'reporter',
    description: 'report results',
    inputSchema: jsonObjectSchema({}, { additionalProperties: true }),
    annotations: { readOnly: true, destructive: false, idempotent: true, risk: 'low', approval: { mode: 'never' } },
    async execute(input) {
      const prev = (input.content ?? input) as { verified: number; failed: number; refused: number; parked: number };
      const entries = readLedger(runDir);
      const summary = summarize(entries);
      appendEntry(runDir, { event: 'run-finished', detail: JSON.stringify(summary) });
      writeMorningReport(runDir);
      return { ...prev, totalCostUsd: summary.totalCostUsd };
    },
  });

  return defineWorkflow({
    name: 'night-ledger',
    steps: [
      inputStep('input'),
      toolStep('scout', scoutTool),
      toolStep('fixer', fixerTool),
      toolStep('verifier', verifierTool),
      toolStep('reporter', reporterTool),
      outputStep('final'),
    ],
  });
}

export async function runNight(deps: NightDeps & { threadId: string; breakpoints?: { after: string[] } }) {
  const { runDir, threadId, breakpoints } = deps;
  appendEntry(runDir, { event: 'run-started', detail: 'Workflow run started' });
  const workflow = buildNightLedgerWorkflow(deps);
  const app = createOmega();
  return app.runWorkflow(workflow, 'night run', {
    threadId,
    checkpointer: createWorkflowCheckpointer({
      store: new FileWorkflowRunStore(runDir + '/workflow-runs.json'),
    }),
    breakpoints,
  });
}
