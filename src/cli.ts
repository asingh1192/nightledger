import { fetchOpenIssues, SonarClientOptions, filePathOf } from './sonar.js';
import { branchNameForIssue, createDraftPr, checkoutBranch, commitAndPush, findOpenPr } from './git.js';
import { runTirionFix } from './tirion.js';
import { verifyFix } from './verifier.js';
import { classifyIssue } from './policy.js';
import { appendEntry } from './ledger.js';
import { writeMorningReport } from './report.js';
import { runNight } from './workflow.js';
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

  await runNight({ projectKey, targetDir, runDir, maxFixes, threadId: runDir });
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
