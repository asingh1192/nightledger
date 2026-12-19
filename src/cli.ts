import { fetchOpenIssues, SonarClientOptions, filePathOf } from './sonar.js';
import { classifyIssue } from './policy.js';
import { appendEntry, summarize, readLedger } from './ledger.js';
import { writeMorningReport } from './report.js';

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
        event: 'fix-refused', 
        issueKey: issue.key, 
        family: classification.family, 
        verdict: 'REFUSE', 
        detail: `Issue ${issue.key} classified as REFUSE: ${classification.reason}` 
      });
    } else {
      parked++;
      appendEntry(runDir, { 
        event: 'issue-parked', 
        issueKey: issue.key, 
        family: classification.family, 
        verdict: 'PARK', 
        detail: `Issue ${issue.key} classified as PARK: ${classification.reason}` 
      });
    }

    console.log(`${classification.verdict}, ${classification.family}, ${filePathOf(issue)}, ${issue.line || 'N/A'}, ${issue.message}`);
  }

  appendEntry(runDir, { event: 'run-finished', detail: 'Scout run finished' });
  const reportPath = writeMorningReport(runDir);

  console.log(`Summary: total=${total}, safe=${safe}, refused=${refused}, parked=${parked}. Report: ${reportPath}`);
}

if (process.argv[2] === 'scout') {
  scout().catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else {
  console.error('Usage: tsx src/cli.ts scout');
  process.exit(1);
}
