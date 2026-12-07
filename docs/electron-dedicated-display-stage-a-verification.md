# Electron Dedicated Display — Stage A verification

Status: **premerge implementation; owner review and manual merge pending**. Stage A is not formally VERIFIED or CLOSED. This document records precommit evidence; commit, PR, and exact-head CI results require the resulting commit and are recorded externally and in PR metadata.

## Authorization and scope

Original owner approval: **OWNER APPROVED — STAGE A ONLY**, recovered from the original Stage A request (SHA-256 `f2e0125347032ea5be1825c65a634f478d02002a4dd0865e4db711c667ae2725`). Continuation owner approval accepts recovered D-01–D-15 and all 40 gates. A one-time Stage A exception permits ordinary PR review and manual merge on `feature/electron-dedicated-display-stage-a` without an inapplicable `Verified-Fix`, `Verified-Micro-Batch`, or `Phase-Final-Acceptance` claim. It authorizes this evidence path. No new micro-batch ID or governance changes. No automatic merge; owner review, manual merge, and postmerge verification remain required. This exception creates no precedent for later work.

Stage A implements a hardware-independent deployment mode model, versioned `display-config.json`, strict validation, safe persistence, conservative pure target resolution, and deterministic tests. Authorized implementation: `apps/desktop/electron/display-config.ts`, `apps/desktop/electron/display-policy.ts`, `tests/display-config.test.ts`, `tests/display-policy.test.ts`. Direct display remains default and existing planner remains unchanged. No live window placement, dedicated activation, fullscreen, recovery UI or IPC, playback, backend, DB, API, MediaMTX, NVD SDK/control, hardware benchmark, dependency upgrade, or later stage.

Deployment context: Windows operator PC currently has one monitor; four monitoring panels form an NVD-driven 2×2 wall on the same LAN. Stage A makes no claim that the PC drives all four panels. D-14 benchmark equivalence remains deferred pending physical hardware and measurements.

## Baseline and preservation

- Suspended Stage A HEAD: `a829c120b61f6dea8182d322cbe2efd17e4eead5`.
- Eligible `origin/main` and actual integrated HEAD: `6b0cb5662f68c0cf7a888fd954fdd447e0bfe002`; tree `526cadaf85e55a96f503894ab550019e971d6b5c`. Fast-forward-only integration after ancestry, path-collision, lock, and protected-worktree checks. Prior main CI run `47764099179` passed 16/16; it is baseline evidence, not Stage A CI.
- Original four-file snapshot: `stage-a-pre-security-remediation-20261206T022026Z-3b153003`, manifest SHA-256 `38510a9efa8e39412b3730e687c9b585fded64543e14f3d79c15ea9526421df8`.
- New preintegration snapshot: `stage-a-exception-20261207T072217Z-fa02e17f/preintegration-snapshot`, manifest SHA-256 `4ed20affa96d8408a317454c54fe5a51d0ce0706c56407ccee7bc8bb2d4d5aca`, 4/4 verified. Four files remained byte-identical immediately after integration. Subsequent implementation corrections are authorized changes.
- Historical evidence inventories and four protected original-worktree user files were verified before integration; original `senkom` worktree was not edited. Incomplete prior Composer vendor was quarantined, 8206/8206 files, before clean install.
- Dependency locks unchanged: `package-lock.json` SHA-256 `5d285bc3f95d43a7c298140986992cbe9c6c22036e06d8fc6c4a1489c47be6f9`; `apps/api/composer.lock` SHA-256 `6157762c3193755c5fd16f21b70d3fb1ad5b9f635c03e1692a7054d993cecca8`. npm lock v3 has 250 entries, `cross-spawn` 7.1.2, affected `minimatch` 11.0.10 and separate nested 5.1.9; Composer lock has 103 packages. PR #102 and #103 npm remediation remains closed.

## Implementation and verification

Preserved implementation provided separate deployment intent, direct default, versioned schema, bounded read, validated atomic write, historical target hints, ephemeral current-process selection, and pure conservative resolver. Review corrected invalid selected `workArea` rejection and added its test. Added simulated pre-rename failure test for prior config preservation and temporary-file cleanup. No live application wiring. Persisted hints always require confirmation, including exact ID/metadata match; current-process selection yields only a candidate, never proof of safe Windows restoration. Duplicate IDs, inconsistent primary, ambiguous candidates, missing targets, primary targets, and invalid geometry do not activate display or fall back to direct mode.

Runtime: Node 24.22.2, npm 11.19.1, PHP 8.4.26, isolated Composer 2.11.1. Clean locked `npm ci`: 219 installed, 0 vulnerabilities. Clean Composer install: 103/103, optimized autoload and Laravel package discovery, exit 0 in 406 seconds. Existing global PHP and Composer were not changed.

Targeted Stage A tests: 50/50 PASS, 0 skip (configuration and policy). Full frontend regression: 344/344 PASS, 0 skip. Browser retry fixture, auto-merge policy self-check, schema suite, lint, typecheck, build, and Electron smoke: PASS. Backend gate results and fresh audit details follow in acceptance record.

Local gate commands, all exit 0: `npm ci`; `npm test` (344/344); focused Stage A `vitest run` (50/50); `npm run lint`; `npm run build` (includes typecheck and contract check); `npm run smoke:desktop`; `node scripts/phase3-retry-browser.mjs`; `node --test scripts/auto-merge.test.mjs` (51/51); schema `vitest run` (33/33); `composer install --no-interaction --prefer-dist` with explicit PHP and isolated PHAR; `composer validate --strict`; `composer check-platform-reqs`; `php apps/api/tools/lint.php` (61 files); `php apps/api/artisan route:list --path=api`; migration and DEMO seed on disposable MySQL 8.4.11; PHPUnit `--fail-on-skipped` (157 tests, 4404 assertions); `node scripts/phase2-smoke.mjs --api-only` (2/2). Disposable MySQL stopped and removed; temporary environment secret removed.

Fresh security audits, all exit 0 and zero advisories/vulnerabilities: `npm audit --json` (full), `npm audit --omit=dev --json` (production), `composer --no-cache audit --locked --format=json -vvv` (full), and same with `--no-dev` (production). npm advisory POST and Packagist advisory GET each returned HTTP 200. NVD physical behavior and external hardware security posture were not audited by these package audits.

## Governance and limits

SA-R04 reconciliation: `pull_request` CI runs without verification-claim condition. Trusted auto-merge rejects absent claim, leaving manual merge. Repository rulesets list empty; main protection endpoint returned HTTP 404 “Branch not protected”; repository reports `allow_auto_merge=false`. The owner exception governs this Stage A PR only. No `AGENTS.md`, `docs/git-workflow.md`, workflow, branch protection, or ruleset change.

Physical Windows/NVD display placement, loss/recovery, fullscreen behavior, performance, and D-14 benchmark: **NOT RUN**, outside Stage A and requiring hardware. NVD physical panel loss may not produce Electron display events. No runtime restoration claim. Candidate commit, PR, and 16/16 exact-head CI cannot be asserted in this self-contained precommit file. Owner review and manual merge remain mandatory; postmerge verification must use actual merge SHA.

## Owner decisions D-01–D-15

| ID   | Owner decision                                                                                                                                |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| D-01 | ACCEPT — Separate deployment placement policy; preserve existing direct planner.                                                              |
| D-02 | ACCEPT — Legacy direct spanning remains the default when configuration is absent.                                                             |
| D-03 | ACCEPT — Separate local display settings window.                                                                                              |
| D-04 | CONDITIONAL ACCEPT — Conservative composite matching; no unsafe automatic matching across reboot or identity changes.                         |
| D-05 | ACCEPT — Versioned main-owned display-config.json using existing atomic persistence primitives.                                               |
| D-06 | CONDITIONAL ACCEPT — Controlled selected-display placement and native fullscreen, subject to Windows runtime proof.                           |
| D-07 | ACCEPT — Hidden viewer and accessible recovery when the dedicated target is missing at startup.                                               |
| D-08 | CONDITIONAL ACCEPT — Revoke presentation eligibility and hide viewer on target loss, subject to safe Windows relocation verification.         |
| D-09 | ACCEPT — Independent PIN-guarded recovery window.                                                                                             |
| D-10 | CONDITIONAL ACCEPT — Automatic restoration only for sufficiently established unique target identity; otherwise require operator confirmation. |
| D-11 | ACCEPT — Suspend dedicated presentation if the target becomes primary.                                                                        |
| D-12 | ACCEPT — Combined main-process presentation eligibility and existing renderer playback ownership rules.                                       |
| D-13 | ACCEPT — Exit focused CCTV view after dedicated target loss; preserve normal carousel and map state where valid.                              |
| D-14 | DEFER — Benchmark equivalence requires actual hardware and measurement evidence.                                                              |
| D-15 | ACCEPT — Staged implementation with separate integration acceptance.                                                                          |

## Original Stage A acceptance gates

Statuses reflect precommit boundary. Commit/PR/CI gates remain NOT RUN here; later results belong in external final evidence and PR metadata.

| Gate | Criterion                                                              | Previous | Precommit | Evidence / boundary                                       |
| ---: | ---------------------------------------------------------------------- | -------- | --------- | --------------------------------------------------------- |
|    1 | Approved PR #101 baseline verified.                                    | PASS     | PASS      | Owner approval, snapshot, integration                     |
|    2 | Owner Stage A authorization respected.                                 | PASS     | PASS      | Owner approval, snapshot, integration                     |
|    3 | Isolated clean implementation worktree.                                | NOT RUN  | PASS      | Owner approval, snapshot, integration                     |
|    4 | Authorized file scope only.                                            | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|    5 | Deployment mode distinct from geometry mode.                           | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|    6 | Legacy direct default preserved.                                       | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|    7 | Versioned configuration schema implemented.                            | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|    8 | Strict runtime validation implemented.                                 | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|    9 | Missing configuration distinguished from read failure.                 | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   10 | Invalid configuration cannot silently become direct.                   | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   11 | Validated atomic persistence primitives implemented.                   | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   12 | Failed write cannot be reported as successful.                         | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   13 | Prior configuration preservation verified within supported guarantees. | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   14 | Persisted identity treated as historical hints.                        | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   15 | Current-session confirmation represented separately.                   | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   16 | Persisted-only match requires confirmation.                            | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   17 | Changed identity requires safe resolution.                             | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   18 | Ambiguity cannot resolve by enumeration order.                         | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   19 | Primary target rejected.                                               | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   20 | Invalid geometry rejected.                                             | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   21 | Missing target cannot trigger direct fallback.                         | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   22 | No automatic unrelated target selection.                               | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   23 | Existing direct planner unchanged.                                     | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   24 | No live application integration.                                       | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   25 | No fullscreen activation.                                              | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   26 | No recovery UI or IPC changes.                                         | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   27 | No CCTV lifecycle changes.                                             | NOT RUN  | PASS      | Four authorized source files; targeted tests; diff review |
|   28 | Required new tests pass.                                               | NOT RUN  | PASS      | 50/50 targeted; 344/344 frontend; 157/4404 backend; smoke |
|   29 | Existing display tests pass.                                           | NOT RUN  | PASS      | 50/50 targeted; 344/344 frontend; 157/4404 backend; smoke |
|   30 | Applicable local regression passes.                                    | NOT RUN  | PASS      | 50/50 targeted; 344/344 frontend; 157/4404 backend; smoke |
|   31 | Fresh local security audits pass.                                      | NOT RUN  | PASS      | Four fresh audits; advisory HTTP 200; zero findings       |
|   32 | Dependency hashes unchanged.                                           | NOT RUN  | PASS      | Two SHA-256 lock hashes above                             |
|   33 | Historical worktrees and evidence preserved.                           | PASS     | PASS      | Historical manifests and protected worktrees              |
|   34 | Complete diff reviewed for scope.                                      | NOT RUN  | PASS      | Five-path diff and secret review before commit            |
|   35 | Final committed-source provenance established.                         | NOT RUN  | NOT RUN   | Requires resulting commit and exact-head CI               |
|   36 | Exact-head mandatory CI 16/16 PASS.                                    | NOT RUN  | NOT RUN   | Requires resulting commit and exact-head CI               |
|   37 | Zero skipped, failed, cancelled, or missing checks.                    | NOT RUN  | NOT RUN   | Requires resulting commit and exact-head CI               |
|   38 | Owner review requirements prepared.                                    | NOT RUN  | PASS      | Owner review and manual merge requirements documented     |
|   39 | PR remains unmerged.                                                   | NOT RUN  | NOT RUN   | Requires open PR                                          |
|   40 | No later stage started.                                                | PASS     | PASS      | No later stage changes                                    |

## Supplemental continuation gates SA-R01–SA-R30

Previous statuses came from preserved continuation evidence. Current statuses reflect precommit boundary; later results belong in external final evidence and PR metadata.

| Gate   | Criterion                                                           | Previous | Precommit | Evidence / boundary                                                          |
| ------ | ------------------------------------------------------------------- | -------- | --------- | ---------------------------------------------------------------------------- |
| SA-R01 | Original owner authorization recovered.                             | PASS     | PASS      | Recovered owner source and 40-gate matrix                                    |
| SA-R02 | Original Stage A scope and acceptance criteria recovered.           | PASS     | PASS      | Recovered owner source and 40-gate matrix                                    |
| SA-R03 | Applicable D-01 through D-15 decisions reconciled.                  | PASS     | PASS      | Recovered owner source and 40-gate matrix                                    |
| SA-R04 | Governance and verification claim requirements resolved.            | BLOCKED  | PASS      | Owner exception; CI and merge enforcement inspection                         |
| SA-R05 | Historical recovery evidence verified.                              | PASS     | PASS      | Historical manifests, four-file snapshot, protected worktrees, eligible main |
| SA-R06 | Initial Stage A preservation verified.                              | PASS     | PASS      | Historical manifests, four-file snapshot, protected worktrees, eligible main |
| SA-R07 | Protected user-worktree state verified.                             | PASS     | PASS      | Historical manifests, four-file snapshot, protected worktrees, eligible main |
| SA-R08 | Eligible main baseline verified.                                    | PASS     | PASS      | Historical manifests, four-file snapshot, protected worktrees, eligible main |
| SA-R09 | New preintegration recovery snapshot verified.                      | NOT RUN  | PASS      | New snapshot, fast-forward integration, lock hashes                          |
| SA-R10 | Actual safe reintegration completed.                                | NOT RUN  | PASS      | New snapshot, fast-forward integration, lock hashes                          |
| SA-R11 | Postintegration preservation verified.                              | NOT RUN  | PASS      | New snapshot, fast-forward integration, lock hashes                          |
| SA-R12 | Approved dependency baseline preserved.                             | NOT RUN  | PASS      | New snapshot, fast-forward integration, lock hashes                          |
| SA-R13 | Preserved implementation reviewed.                                  | NOT RUN  | PASS      | Four-file review, corrections, 50/50 targeted tests, original gates          |
| SA-R14 | Stage A implementation completed within scope.                      | NOT RUN  | PASS      | Four-file review, corrections, 50/50 targeted tests, original gates          |
| SA-R15 | Configuration acceptance tests passed.                              | NOT RUN  | PASS      | Four-file review, corrections, 50/50 targeted tests, original gates          |
| SA-R16 | Display policy acceptance tests passed.                             | NOT RUN  | PASS      | Four-file review, corrections, 50/50 targeted tests, original gates          |
| SA-R17 | Direct mode behavior preserved.                                     | NOT RUN  | PASS      | Four-file review, corrections, 50/50 targeted tests, original gates          |
| SA-R18 | Original Stage A mandatory acceptance criteria satisfied.           | NOT RUN  | PASS      | Four-file review, corrections, 50/50 targeted tests, original gates          |
| SA-R19 | Required frontend regression passed.                                | NOT RUN  | PASS      | 344/344 frontend; 157/4404 backend; browser, schema, HTTP, smoke             |
| SA-R20 | Required backend regression passed.                                 | NOT RUN  | PASS      | 344/344 frontend; 157/4404 backend; browser, schema, HTTP, smoke             |
| SA-R21 | Required integration and smoke checks passed.                       | NOT RUN  | PASS      | 344/344 frontend; 157/4404 backend; browser, schema, HTTP, smoke             |
| SA-R22 | npm full audit passed.                                              | NOT RUN  | PASS      | Four fresh audits, HTTP 200, zero findings                                   |
| SA-R23 | npm production audit passed.                                        | NOT RUN  | PASS      | Four fresh audits, HTTP 200, zero findings                                   |
| SA-R24 | Composer full audit passed.                                         | NOT RUN  | PASS      | Four fresh audits, HTTP 200, zero findings                                   |
| SA-R25 | Composer production audit passed.                                   | NOT RUN  | PASS      | Four fresh audits, HTTP 200, zero findings                                   |
| SA-R26 | Verification claim and tracked evidence valid.                      | NOT RUN  | PASS      | Owner-authorized evidence and omission of inapplicable claims                |
| SA-R27 | Final authorized diff verified.                                     | NOT RUN  | PASS      | Five-path final diff and secret review                                       |
| SA-R28 | Commit, remote branch, and PR identity verified.                    | NOT RUN  | NOT RUN   | Requires commit, push, PR                                                    |
| SA-R29 | Exact-head mandatory CI 16/16 PASS.                                 | NOT RUN  | NOT RUN   | Requires exact PR head CI 16/16                                              |
| SA-R30 | Final preservation, cleanup, and owner review preparation complete. | NOT RUN  | NOT RUN   | Requires final cleanup and owner-review preparation                          |
