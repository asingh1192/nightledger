import { fetchOpenIssues, SonarClientOptions, filePathOf } from './sonar.js';
import { branchNameForIssue, createDraftPr, checkoutBranch, commitAndPush, findOpenPr } from './git.js';
import { runTirionFix } from './tirion.js';
import { verifyFix } from './verifier.js';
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
  const targetDir = process.env.TARGET_DIR || '../debt-orchard';
  const runDir = process.env.RUN_DIR || 'runs/e2e';
  const maxFixes = parseInt(process.env.MAX_FIXES || '1', 10);
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const execFileAsync = promisify(execFile);
  const execFn: import('./tirion.js').ExecFn = async (cmd, args, opts) => execFileAsync(cmd, args, { cwd: opts.cwd, timeout: opts.timeoutMs });

  appendEntry(runDir, { event: 'run-started', detail: `Starting night mode for ${projectKey}` });

  const issues = await fetchOpenIssues({ projectKey });
  
  try {
    // Checkout main
    await execFn('git', ['checkout', 'main'], { cwd: targetDir, timeoutMs: 30000 });
    await execFn('git', ['pull', '--ff-only'], { cwd: targetDir, timeoutMs: 30000 });
  
    let fixedCount = 0;
    for (const issue of issues) {
      const classification = classifyIssue(issue);
      if (classification.verdict === 'SAFE') {
        if (fixedCount >= maxFixes) {
          appendEntry(runDir, { 
            event: 'issue-parked', 
            issueKey: issue.key, 
            family: classification.family, 
            detail: `Max fixes reached: ${fixedCount}` 
          });
          continue;
        }
        const branch = branchNameForIssue(issue.key);
        const openPrUrl = await findOpenPr(targetDir, branch, execFn);
        if (openPrUrl) {
          appendEntry(runDir, { 
            event: 'issue-parked', 
            issueKey: issue.key, 
            family: classification.family, 
            detail: `Already has open PR: ${openPrUrl}` 
          });
          continue;
        }

        try {
          await execFn('git', ['checkout', 'main'], { cwd: targetDir, timeoutMs: 30000 });
          await execFn('git', ['checkout', '-B', branch], { cwd: targetDir, timeoutMs: 30000 });
          
          const result = await runTirionFix({ cwd: targetDir, issue, execFn });
          appendEntry(runDir, { 
            event: 'fix-attempted', 
            issueKey: issue.key, 
            detail: result.finalText,
            costUsd: result.costUsd || 0,
            tokensIn: result.tokensIn || 0,
            tokensOut: result.tokensOut || 0
          });
          
          const proof = await verifyFix({ cwd: targetDir, testCommand: ['npm', 'test'], execFn });
          if (proof.ok) {
            appendEntry(runDir, { 
              event: 'fix-verified', 
              issueKey: issue.key, 
              detail: `Verified: ${proof.files.join(', ')}, lines: ${proof.totalLines}, tests passed` 
            });
            await execFn('git', ['add', '-A'], { cwd: targetDir, timeoutMs: 30000 });
            await execFn('git', ['commit', '-m', `fix(sonar): ${classification.family} in ${filePathOf(issue)}`], { cwd: targetDir, timeoutMs: 30000 });
            await execFn('git', ['push', '-u', 'origin', branch], { cwd: targetDir, timeoutMs: 30000 });
            
            const prUrl = await createDraftPr(targetDir, branch, `NightLedger: fix ${classification.family} in ${filePathOf(issue)}`, `Sonar key: ${issue.key}\nRule: ${issue.rule}\nMessage: ${issue.message}\nProof:\n${proof.files.join(', ')}\nTotal lines: ${proof.totalLines}\nRollback: close this PR and delete branch`, execFn);
            appendEntry(runDir, { event: 'pr-opened', branch, detail: prUrl });
            console.log(`PR opened: ${prUrl}`);
            fixedCount++;
          } else {
            throw new Error(`Proof failed: ${proof.reasons.join(', ')}`);
          }
        } catch (err) {
          appendEntry(runDir, { event: 'fix-attempted', issueKey: issue.key, detail: `Failed: ${err instanceof Error ? err.message : String(err)}` });
          await execFn('git', ['checkout', '--', '.'], { cwd: targetDir, timeoutMs: 30000 });
          await execFn('git', ['clean', '-fd'], { cwd: targetDir, timeoutMs: 30000 });
          await execFn('git', ['checkout', 'main'], { cwd: targetDir, timeoutMs: 30000 });
          try { await execFn('git', ['branch', '-D', branch], { cwd: targetDir, timeoutMs: 30000 }); } catch {}
        }
      } else if (classification.verdict === 'REFUSE') {
        appendEntry(runDir, { 
          event: 'issue-classified', 
          issueKey: issue.key, 
          family: classification.family, 
          verdict: 'REFUSE', 
          detail: `Issue ${issue.key} classified as REFUSE: ${classification.reason}` 
        });
        appendEntry(runDir, { event: 'fix-refused', issueKey: issue.key, family: classification.family, detail: classification.reason });
      } else {
        appendEntry(runDir, { 
          event: 'issue-classified', 
          issueKey: issue.key, 
          family: classification.family, 
          verdict: 'PARK', 
          detail: `Issue ${issue.key} classified as PARK: ${classification.reason}` 
        });
        appendEntry(runDir, { event: 'issue-parked', issueKey: issue.key, family: classification.family, detail: classification.reason });
      }
    }
  } finally {
    await execFn('git', ['checkout', 'main'], { cwd: targetDir, timeoutMs: 30000 });
    appendEntry(runDir, { event: 'run-finished', detail: 'Night run finished' });
    const reportPath = writeMorningReport(runDir);
    console.log(`Night run finished. Report: ${reportPath}`);
  }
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
