# NightLedger

## No Proof, No PR

NightLedger is an automated technical debt orchard manager. It systematically scouts, classifies, fixes, and verifies technical debt in your codebase, ensuring that every automated fix is fully verified before a pull request is created.

Sonar tells you what is wrong. NightLedger decides what is safe to fix, verifies it, and refuses the rest.

## Omega Agents

- **Scout**: Fetches open issues from SonarQube and classifies them based on risk and safety.
- **Fixer**: Attempts automated fixes for issues classified as "SAFE".
- **Verifier**: Runs test suites against the fixes to ensure correctness.
- **Reporter**: Compiles a morning report and maintains a ledger of all actions taken.

## Integration

- **Tirion**: Headless automated coding agent that applies fixes.
- **SonarQube Cloud**: The authoritative source for debt identification.

## Trust Rules

- **Branch Isolation**: All fixes are performed on feature branches; `main` remains untouched by automatic commits.
- **Draft PRs**: Fixes are only submitted as draft pull requests, requiring human review and merge.
- **Capacity Caps**: Strict limits on daily fixes, attempts per issue, and diff size.
- **Refusals**: Risky or ambiguous debt categories are refused outright.
- **Sensitive Path Park**: Code in security-sensitive paths is automatically parked for manual review.
- **Human Merges**: No automatic merging is performed; all fixes require human oversight.

## Quickstart

```bash
npm install
npm test
npm run scout
MAX_FIXES=1 npm run night
```

For continuous monitoring, use watch mode:

```bash
WATCH_MINUTES=370 CYCLE_MINUTES=30 npm run night
```

NightLedger maintains an honest record of its progress and resumes from the last completed role, ensuring reliability in case of interruption.

## Debt Orchard

NightLedger is designed to operate on the `debt-orchard` repository, where debt is seeded and disclosed, facilitating transparent orchard management.

## Tools and Models

- **Tirion**: Governed coding workflow for automated interventions.
- **Gemini Flash-Lite**: Model behind Tirion fixes. Classification and verification are deterministic code, no LLM.
- **Muse**: Planning, code review. Tirion wrote and fixed the code.

## SonarQube

Quality gate passing on main: https://sonarcloud.io/project/overview?id=asingh1192_nightledger

## Run evidence

Six-hour unattended run 2026-12-21 14:17-20:27 IST: 9 verified, 7 refused, 14 parked, 0 failed, $0.0609. Eight new draft PRs opened; the ninth verified fix already had PR #12 from an earlier run. Ledger and report: runs/2026-12-21b/. Fix cap is a deliberate budget guard; after cap, crew heartbeat-watches until deadline.

## License

MIT License
