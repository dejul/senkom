# Electron Dedicated Display Stage B — premerge verification

Status: **IMPLEMENTED; LOCAL GATES PASS; EXACT-HEAD CI PENDING; OWNER REVIEW PENDING** (2026-12-08, Asia/Jakarta). Stage B remains open. No merge authorized.

## Authorization and baseline

OD-B18 approved implementation through exact-head PR CI. Branch `feature/electron-dedicated-display-stage-b` uses isolated `D:\BSD\Project\Web\senkom-stage-b` worktree. Approved `origin/main` and remote main: `cb15aeb5a740d8024b618d7a1fb15477112b2f63`; tree `e56cdaf771e028f44bf2abbe153859da751729f3`. Final replacement contract manifest SHA-256 `b52e202eb1b9411b33fd5f9903d5b790ef8cec65fd15be5871585ef4f112f361`; 22/22 entries rechecked. Stage A PR #104 remains historical closure. Main worktree stays at `6ff06e62e110f22a437e0ebc3e1e84788eb4940a`; four user-modified files retain preflight SHA-256 values.

Approved one-time governance exception permits claim-free manual-review PR. Electron main, admin, security, preloads, and existing smoke script require manual protected-path review. Both new preloads require independent security review. Trusted auto-merge rejection of a claim-free PR is expected; mandatory PR CI remains required. No verification claim or auto-merge is requested.

## Implementation and boundaries

Main process owns singleton Settings and Recovery windows, tray, shared PIN attempt budget, role/WebContents/document grants, nine fixed IPC channels, bounded configuration revisions, one serialized write queue, native restore confirmation, and fresh display-target validation. Separate preloads expose only role methods. Built windows use sandbox, context isolation, CSP, route/asset allowlist, and navigation/popup restrictions. Settings displays desired configuration separately from active Direct runtime. Recovery works while Viewer hidden or renderer failed. Stage C/D placement and CCTV changes remain absent. Single physical monitor provides no eligible non-primary target; multi-display cases use synthetic fixtures. D-14 remains deferred, physical NVD connectivity unverified, historical SB-R03 blocked.

Changed paths are restricted to approved list: `apps/desktop/electron/{main,admin,security,settings-preload,recovery-preload}.ts`, `apps/desktop/{settings,recovery}.html`, `apps/desktop/src/{settings,recovery}.tsx`, `apps/desktop/vite.{main.config,config}.mts`, `tests/stage-b-{settings,recovery}.test.ts`, `scripts/electron-smoke.cjs`, and this file. The other approved test files did not need changes. Conditional `preload.ts`, `display-config.ts`, and `display-policy.ts` remain unchanged. Dependency manifests, locks, CI, and governance files remain unchanged.

## Local gates

| Gate                                          | Result                                                                                                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`                                      | PASS, exit 0                                                                                                                                                                    |
| `npm test`                                    | PASS, 44 files, 350 tests, exit 0                                                                                                                                               |
| `npm run lint`                                | PASS, ESLint, Prettier, contracts, exit 0                                                                                                                                       |
| `npm run build`                               | PASS, contracts, typecheck, desktop/Admin builds, exit 0                                                                                                                        |
| `npm run smoke:desktop`                       | PASS, seven actual Windows Electron scenarios, exit 0; includes tray, hidden/failed Viewer, Settings/Recovery, simulated displays, close/revocation, restore, browser rendering |
| Schema suite                                  | PASS, 33/33, exit 0                                                                                                                                                             |
| Browser retry suite                           | PASS, exit 0                                                                                                                                                                    |
| PHP lint / Composer validate / platform check | PASS, exit 0                                                                                                                                                                    |
| PHPUnit with disposable MySQL                 | PASS, 157 tests, 4,404 assertions, exit 0                                                                                                                                       |
| Phase 2A HTTP smoke with disposable MySQL     | PASS, 2 tests, exit 0                                                                                                                                                           |
| npm full / production audits                  | PASS, zero vulnerabilities, exit 0 each                                                                                                                                         |
| Composer full / production locked audits      | PASS, zero advisories, valid JSON response, exit 0 each                                                                                                                         |

Node 24.22.2, npm 11.19.1, PHP 8.4.26, Composer 2.11.1. Composer's ordinary local install stalled while generating optimized autoload files; `composer install --no-scripts --no-autoloader` passed, installed package inventory matched Stage A, and only generated ignored autoload files were copied from Stage A vendor. Laravel route listing, PHPUnit, and HTTP smoke passed. CI must run its ordinary locked install independently. No dependency lock changed. SHA-256: `package-lock.json` `5d285bc3f95d43a7c298140986992cbe9c6c22036e06d8fc6c4a1489c47be6f9`; `apps/api/composer.lock` `6157762c3193755c5fd16f21b70d3fb1ad5b9f635c03e1692a7054d993cecca8`.

## Negative matrix

All 32 cases exercised by focused tests, built Electron smoke, existing Stage A tests, and reviewed main-process guards. `tests/stage-b-settings.test.ts`, `tests/stage-b-recovery.test.ts`, `tests/display-config.test.ts`, and `scripts/electron-smoke.cjs` contain assertions; smoke artifacts include `stage-b-windows.json` and Settings/Recovery captures. Results below are local PASS; CI must rerun mandatory suite.

| Case     | Result and evidence                                                                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SB-NEG01 | PASS; wrong PIN false, no grant; gate test and Electron smoke                                                                                                |
| SB-NEG02 | PASS; locked Settings read rejects; Electron smoke                                                                                                           |
| SB-NEG03 | PASS; expiry at exact boundary; gate test                                                                                                                    |
| SB-NEG04 | PASS; Viewer bridge absent, sender role guard; Electron smoke                                                                                                |
| SB-NEG05 | PASS; role grants isolated, opposite bridge absent; gate test and Electron smoke                                                                             |
| SB-NEG06 | PASS; foreign WebContents rejected; Electron smoke                                                                                                           |
| SB-NEG07 | PASS; subframe rejected by route predicate; focused test                                                                                                     |
| SB-NEG08 | PASS; malformed save and arity rejected; Electron smoke and focused route test                                                                               |
| SB-NEG09 | PASS; unknown save field rejected; Electron smoke                                                                                                            |
| SB-NEG10 | PASS; version 2 save rejected; Electron smoke                                                                                                                |
| SB-NEG11 | PASS; primary target rejected; focused test and Electron smoke                                                                                               |
| SB-NEG12 | PASS; role bridge isolation and sender guard; Electron smoke                                                                                                 |
| SB-NEG13 | PASS; locked Recovery restore rejected before dialog; Electron smoke                                                                                         |
| SB-NEG14 | PASS; pre-rename prior file preserved, post-rename uncertainty observed, read-only write rejected; Stage A and Stage B tests plus Electron smoke             |
| SB-NEG15 | PASS; repeat tray Settings reuses window ID; Electron smoke                                                                                                  |
| SB-NEG16 | PASS; repeat tray Recovery reuses window ID while Viewer hidden; Electron smoke                                                                              |
| SB-NEG17 | PASS; hidden Viewer leaves tray Recovery accessible; Electron smoke                                                                                          |
| SB-NEG18 | PASS; failed Viewer renderer leaves Recovery accessible; Electron smoke                                                                                      |
| SB-NEG19 | PASS; stale document/grant rejected after reload/close; focused test and Electron smoke                                                                      |
| SB-NEG20 | PASS; late PIN grant revoked, queued save cancelled, started rename completes with observed file and no privileged response; focused test and Electron smoke |
| SB-NEG21 | PASS; reload and wrong route revoke/reject; focused test and Electron smoke                                                                                  |
| SB-NEG22 | PASS; exact bridge method keys, Viewer and opposite role bridge absent; Electron smoke                                                                       |
| SB-NEG23 | PASS; shared concurrent PIN admission and five-attempt cap; focused test                                                                                     |
| SB-NEG24 | PASS; in-flight verifier cannot grant after lock; focused test                                                                                               |
| SB-NEG25 | PASS; stale configuration revision rejected; Electron smoke                                                                                                  |
| SB-NEG26 | PASS; queued save revoked before write; Electron smoke                                                                                                       |
| SB-NEG27 | PASS; target becomes primary; focused test and Electron smoke                                                                                                |
| SB-NEG28 | PASS; target disappears/ambiguous; focused test and Electron smoke                                                                                           |
| SB-NEG29 | PASS; native confirmation cancel preserves file; Electron smoke                                                                                              |
| SB-NEG30 | PASS; restore changes saved config, preserves Viewer bounds/fullscreen; Electron smoke                                                                       |
| SB-NEG31 | PASS; synthetic tray initialization failure keeps protected Viewer, readiness false; task-owned tray-failure Electron scenario                               |
| SB-NEG32 | PASS; exact route mismatch rejected; focused test and Electron smoke                                                                                         |

## Acceptance and remaining gates

SB-AC01–29: local/preflight PASS. SB-AC30: **PENDING**, independent owner review of exact final PR head. SB-AC31: **PENDING**, claim-free PR, exact-head 16/16 CI, owner ACCEPT, manual merge. SB-AC32: **NOT RUN**, postmerge SHA/tree, CI, and closure. Hence no 32/32 acceptance claim. Stage B closure remains pending.

Before commit: check `git diff --check`, exact changed paths, each staged file, secret patterns, official remote, branch, and protected user files. After commit: record local/remote SHA, tree, PR URL, exact-head CI URL and 16 step results in external evidence package `D:\BSD\Project\Web\www\senkom-recovery\stage-b-implementation-20261208`; produce non-self-referential SHA-256 manifest. Owner must review exact PR head and independently record ACCEPT before manual merge. No merge or postmerge work in this batch.
