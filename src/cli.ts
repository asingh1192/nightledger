import { fetchOpenIssues, SonarClientOptions, filePathOf } from './sonar.js';
import { branchNameForIssue, createDraftPr, checkoutBranch, commitAndPush, findOpenPr } from './git.js';
import { runTirionFix } from './tirion.js';
import { verifyFix } from './verifier.js';
import { classifyIssue } from './policy.js';
import { appendEntry } from './ledger.js';
import { writeMorningReport } from './report.js';
import { runNight } from './workflow.js';
import { CAPS } from './policy.js';
import path from 'node:path';

async function scout() {
  const projectKey = process.env.SONAR_PROJECT_KEY || 'asingh1192_debt-orchard';
  const runDir = process.env.RUN_DIR || 'runs/dry-run';

  appendEntry(runDir, { event: 'run-started', detail: `Starting scout for project ${projectKey}` });

  const options: SonarClientOptions = { projectKey };
  const issues = await fetchOpenIssues(options);

  let total = 0;
  let safe = 0;
  let refused = 0;
  let parked = 0;

  for (const issue of issues) {
    const classification = classifyIssue(issue);
    total++;

    if (classification.verdict === 'SAFE') {
      safe++;
      appendEntry(runDir, { 
        event: 'issue-classified', 
        issueKey: issue.key, 
        family: classification.family, 
        verdict: 'SAFE', 
        detail: `Issue ${issue.key} classified as SAFE: ${classification.reason}` 
      });
    } else if (classification.verdict === 'REFUSE') {
      refused++;
      appendEntry(runDir, { 
        event: 'issue-classified', 
        issueKey: issue.key, 
        family: classification.family, 
        verdict: 'REFUSE', 
        detail: `Issue ${issue.key} classified as REFUSE: ${classification.reason}` 
      });
      appendEntry(runDir, { 
        event: 'fix-refused', 
        issueKey: issue.key, 
        family: classification.family, 
        detail: classification.reason 
      });
    } else {
      parked++;
      appendEntry(runDir, { 
        event: 'issue-classified', 
        issueKey: issue.key, 
        family: classification.family, 
        verdict: 'PARK', 
        detail: `Issue ${issue.key} classified as PARK: ${classification.reason}` 
      });
      appendEntry(runDir, { 
        event: 'issue-parked', 
        issueKey: issue.key, 
        family: classification.family, 
        detail: classification.reason 
      });
    }

    console.log(`${classification.verdict}, ${classification.family}, ${filePathOf(issue)}, ${issue.line || 'N/A'}, ${issue.message}`);
  }

  appendEntry(runDir, { event: 'run-finished', detail: 'Scout run finished' });
  const reportPath = writeMorningReport(runDir);

  console.log(`Summary: total=${total}, safe=${safe}, refused=${refused}, parked=${parked}. Report: ${reportPath}`);
}

async function night() {
  const projectKey = process.env.SONAR_PROJECT_KEY || 'asingh1192_debt-orchard';
  const targetDir = path.resolve(process.env.TARGET_DIR || '../debt-orchard');
  const runDir = process.env.RUN_DIR || 'runs/e2e';
  const maxFixes = Number.parseInt(process.env.MAX_FIXES || '1', 10);
  const watchMinutes = Number.parseInt(process.env.WATCH_MINUTES || '0', 10);
  const cycleMinutes = Number.parseInt(process.env.CYCLE_MINUTES || '30', 10);
  const start = Date.now();
  const deadline = start + watchMinutes * 60000;
  let cycle = 0;
  let fixesAttempted = 0;
  while (true) {
    cycle++;
    const cycleStart = Date.now();
    console.log(`[${new Date().toISOString()}] Cycle ${cycle} started`);
    appendEntry(runDir, { event: 'heartbeat', detail: `Cycle ${cycle} started` });
    try {
      const perCycle = watchMinutes > 0 ? 1 : maxFixes;
      await runNight({ projectKey, targetDir, runDir, maxFixes: perCycle, threadId: `${runDir}-cycle-${cycle}` });
      fixesAttempted += perCycle;
    } catch (e) {
      console.error(`[${new Date().toISOString()}] Cycle ${cycle} error:`, e);
      appendEntry(runDir, { event: 'heartbeat', detail: `Cycle ${cycle} error: ${e}` });
    }
    if (watchMinutes === 0 || Date.now() >= deadline) break;
    if (fixesAttempted >= CAPS.maxFixesPerNight) {
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, Math.min(5 * 60000, deadline - Date.now())));
        appendEntry(runDir, { event: 'heartbeat', detail: 'Fix cap reached, watching until deadline' });
        console.log(`[${new Date().toISOString()}] Heartbeat: fix cap reached, watching`);
      }
      break;
    }
    const wakeAt = Math.min(cycleStart + cycleMinutes * 60000, deadline);
    while (Date.now() < wakeAt) {
      await new Promise((r) => setTimeout(r, Math.min(5 * 60000, wakeAt - Date.now())));
      appendEntry(runDir, { event: 'heartbeat', detail: `Cycle ${cycle} sleeping` });
      console.log(`[${new Date().toISOString()}] Heartbeat: cycle ${cycle} sleeping`);
    }
    if (Date.now() >= deadline) break;
  }
  console.log(`Night run finished. Report: ${runDir}/MORNING_REPORT.md`);
}

if (process.argv[2] === 'scout') {
  scout().catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else if (process.argv[2] === 'night') {
  night().catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else {
  console.error('Usage: tsx src/cli.ts scout|night');
  process.exit(1);
}
