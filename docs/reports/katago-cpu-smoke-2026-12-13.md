# KataGo CPU smoke test report

- Date: 2026-12-13 (UTC)
- Repository: f73272107-droid/katago-web
- Pull request: #3
- Tested branch commit: 8c3ff08b4c28a9d6f66bb457a947bd507a98055d
- PR merge commit: caa51d1aa393a7526cc6f720256c5968d6555d22
- Workflow run: https://github.com/f73272107-droid/katago-web/actions/runs/49084240461
- Result: PASS

## Environment

- GitHub-hosted runner: Ubuntu 26.04, x64
- KataGo: v1.18.1, Eigen CPU backend
- Neural network: kata1-tf3-b11c768-s12652M-d6659M
- Board size: 19x19
- Rules: Chinese
- Komi: 7.5
- Smoke-test search budget: maxVisits 4 (connectivity check only; not a strength benchmark)

## Verified result

The real KataGo process started, loaded the neural-network model, accepted the GTP setup commands, and returned a legal-looking coordinate response:

```text
= R16
KataGo process exit code: 0
```

The workflow's coordinate-response assertion passed. All workflow steps, including artifact upload, completed successfully.

## Timing

- Workflow run started: 2026-12-13 07:54:38 UTC
- Workflow run completed: 2026-12-13 07:55:09 UTC
- End-to-end workflow duration: approximately 31 seconds
- GTP command phase began around 07:54:51.9 UTC and finished around 07:55:04.9 UTC (approximately 13 seconds, including engine/model startup and the test move).

## Issues found and corrected

1. The first run used a relative KataGo executable path; the next run used an absolute executable path.
2. The following run exposed a relative config-file path across separate Actions steps. The workflow now exports an absolute config path.
3. Diagnostic output is retained and the result artifact is uploaded even when the engine step fails.

After these fixes, the CPU smoke workflow passed on the PR head commit immediately before PR #3 was merged. This is a real-engine startup/model-load/GTP smoke test, not a full-strength benchmark and not yet a live web-to-engine integration test.

## Artifact

- Artifact name: katago-cpu-smoke-result
- Artifact ID: 16663078414
- Retention expiry: 2026-12-20
- Artifact page: https://github.com/f73272107-droid/katago-web/actions/runs/49084240461/artifacts/16663078414

## Post-merge verification on main

A second smoke test was run after PR #3 was merged. The workflow was configured to run on pushes to `main`, and this run used the post-merge main commit.

- Main commit: 554a32b45c208b64595f45f6411c798c6dd8ed03
- Workflow run: https://github.com/f73272107-droid/katago-web/actions/runs/49084542327
- Result: PASS
- GTP response: `= R16`
- KataGo process exit code: `0`
- Runner start: 2026-12-13 07:58:14 UTC
- Workflow completion: 2026-12-13 07:58:52 UTC
- End-to-end duration: approximately 38 seconds
- Artifact ID: 16663009344
- Artifact expiry: 2026-12-20

The main-branch Tests, Browser Tests, and deployment workflows for the same commit also completed successfully.

This confirms the real KataGo CPU engine and model can run in GitHub Actions after the PR merge. It does not yet connect a live browser request to a running engine: GitHub Actions jobs are temporary, and the current workflow is a smoke-test job.
