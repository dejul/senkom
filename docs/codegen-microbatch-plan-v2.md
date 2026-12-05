# SENKOM — Code Generation Micro-Batch Plan V2

> **Status:** Rencana usulan pengganti `docs/codegen-plan.md` setelah ditinjau dan diterapkan ke repository. Ini adalah rencana dokumentasi, bukan bukti implementasi atau hasil tes baru.
> **Sumber:** `codegen-plan(2).md`, `phase-2-checkpoint(3).md`, `phase-2-wip-audit(1).md`, `phase-2-verification(1).md`, `phase-2-approval(2).md`, dan SENKOM Technical Specification v1.1.0-draft.

## Repository state update (2026-11-25)

Parent 3-04 integrated acceptance (2026-12-02): verified `main` baseline `eff589179582a17c7ab2aa0559b1f0d74d8df181` follows 3-04a/b/c formal closure; [PR #88](https://github.com/dejul/senkom/pull/88), [PR #90](https://github.com/dejul/senkom/pull/90), and [PR #92](https://github.com/dejul/senkom/pull/92) exact-merge-SHA mandatory CI each passed 16/16, zero skipped. Original 3-04 gate combines visible-only carousel ownership, focus/pause/restore, per-camera retry/backoff, and isolation of another feed and map. Fresh full frontend 306/306, policy 51/51, PHPUnit 157/4,404/zero skipped, HTTP smoke 2/2, Chrome retry, lint/build/Desktop smoke and audits PASS. Final-tree owned Electron lab 10/10 stages and two gateway runs each 18 PASS/one retained WARN remain inherited because only documentation changed afterward. **3-04 PARENT TECHNICAL ACCEPTANCE PASS — FORMAL DOCUMENTATION PR REVIEW, MERGE AND EXACT-MERGE CI PENDING**. 3-05 NOT STARTED; Phase 3 WIP. [Parent matrix](phase-3-verification.md#parent-3-04-integrated-acceptance-and-formal-closure-preparation-2026-12-02).

3-04c postmerge verification (2026-12-01): [PR #91](https://github.com/dejul/senkom/pull/91) owner ACCEPTED exact 11-file head `d11d6407288241a805693d60078d69f0ee1d6251`, including four protected runtime scripts, before manual merge `d5eb656f5c5c69fef294905c3bf7c0dd476f052b`. Reviewed and merged tree `dbc0df6ace4ce31844872f84eba17ee85ffcee4a` is identical. [Exact-merge-SHA CI 46592741932](https://github.com/dejul/senkom/actions/runs/46592741932) passed 16/16 mandatory, zero skipped. Fresh postmerge frontend 306/306, policy 51/51, Chrome retry fixture, lint/build/Desktop smoke and dependency audits PASS; PHPUnit/HTTP and owned integrated lab remain identical-tree premerge evidence plus exact-merge CI. **3-04c POSTMERGE VERIFIED — FORMAL DOCUMENTATION PR MERGE AND POSTMERGE CI PENDING**; after those gates pass, **VERIFIED — CLOSED** without another reconciliation PR. Parent 3-04 and 3-05 NOT STARTED; Phase 3 WIP. [Closure evidence](phase-3-verification.md#3-04c-postmerge-verification-and-formal-closure-2026-12-01).

3-04c implementation (2026-12-01): verified baseline [PR #90](https://github.com/dejul/senkom/pull/90) merge `70b3518a64fe6b0cbf45d1f50f6ade7f7afd3c5a`, [exact-merge-SHA CI](https://github.com/dejul/senkom/actions/runs/46576463348) 16/16 mandatory PASS, zero skipped; 3-04a/b VERIFIED — CLOSED. Branch `feature/phase-3-04c` adds per-mounted-camera transient playback retry and failure isolation without contract/dependency/gateway change. Local Vitest 306/306, policy 51/51, PHPUnit 157/4,404/zero skipped, HTTP smoke 2/2, build/lint/Desktop smoke/audits PASS. Owned integrated lab 10/10 stages; two gateway runs each 18 PASS/one retained WARN, including two-camera Electron recovery and frame progression. **3-04c WIP — LOCAL ACCEPTANCE PASS; EXACT-HEAD CI, OWNER REVIEW, MANUAL MERGE AND POSTMERGE VERIFICATION PENDING**. Protected scripts require owner review/manual merge. Parent 3-04 and 3-05 NOT STARTED; Phase 3 WIP. [Full evidence](phase-3-verification.md#3-04c-per-camera-retry-backoff-and-failure-isolation-2026-12-01).

3-04b postmerge verification (2026-12-01): [PR #89](https://github.com/dejul/senkom/pull/89) owner reviewed and explicitly ACCEPTED exact seven-file head `5862356d6634942fbbfb5485fc2059d2f15ce8d1`, including both protected scripts, before manual merge `3b71b0eb003c883240d76af747fd1495347e6533`. Reviewed and merged tree `7c27ad2b7f3262cd0802f082f51282074a739c0a` is identical. [Exact-merge-SHA CI 46554205597](https://github.com/dejul/senkom/actions/runs/46554205597) passed 16/16 mandatory, zero skipped; current locked Composer and npm audits PASS. Technical/procedural acceptance PASS. **3-04b POSTMERGE VERIFIED — FORMAL DOCUMENTATION PR MERGE AND POSTMERGE CI PENDING**. 3-04a VERIFIED — CLOSED; 3-04c, parent 3-04 and 3-05 NOT STARTED; Phase 3 WIP. [Closure evidence](phase-3-verification.md#3-04b-postmerge-verification-and-closure-evidence-2026-12-01).

3-04b focus/pause/restore implementation (2026-12-01): branch `feature/phase-3-04b` from verified 3-04a merge `f5e822bf95aa1fbb6894d2e5653b346fe64c116f`. Focus shows one keyed camera tile in the carousel, preserving its player; automatic paging pauses without pausing video, prior page/manual pause state survive exit, and map stays interactive. Fresh integrated synthetic runtime PASS 10/10, two gateway runs each 17 PASS/one retained WARN; focus, restoration, player reuse and WHEP DELETE assertions PASS. Full regression and audits PASS. **3-04b WIP — LOCAL ACCEPTANCE PASS; EXACT-HEAD CI, OWNER REVIEW, MANUAL MERGE AND POSTMERGE VERIFICATION PENDING**. 3-04a VERIFIED — CLOSED; 3-04c and parent 3-04 NOT STARTED. [Evidence](phase-3-verification.md#3-04b-focused-camera-pause-and-restore-2026-12-01).

3-04a visible-only carousel implementation (2026-11-30): branch `feature/phase-3-04a` from parent 3-03 closure merge `630e82680a753b1654908147fa965df326dda2e6`. Visible enabled tiles now own gateway players; page change, offline state, document hide and unmount release players. Existing parent synthetic gate PASS 10/10 after scoped lab assertion update; full regression and audits PASS. **3-04a WIP — LOCAL ACCEPTANCE PASS; PR CI, OWNER REVIEW, MANUAL MERGE AND POSTMERGE VERIFICATION PENDING**. 3-04b/c and parent 3-04 NOT STARTED. [Evidence](phase-3-verification.md#3-04a-carousel-visible-only-stream-lifecycle-2026-11-30).

3-03 parent integrated acceptance (2026-11-30): children 3-03a and 3-03b **VERIFIED — CLOSED** through [PR #84](https://github.com/dejul/senkom/pull/84) and [PR #86](https://github.com/dejul/senkom/pull/86), respectively. PR #86 merge `710bab94990c38ec39b505fb99846874ba767300` passed [exact-merge-SHA CI](https://github.com/dejul/senkom/actions/runs/46384169176) 16/16 mandatory, zero skipped. Fresh integrated parent lab on that merged tree passed ten stages and two gateway runs, each 17 PASS/one retained MediaMTX HTTP 500 WARN; full regression and current security audits PASS. Parent 3-03 **TECHNICAL ACCEPTANCE PASSED; DOCUMENTATION PR CI, OWNER REVIEW, MANUAL MERGE AND POSTMERGE VERIFICATION PENDING**. Phase 3 remains WIP; 3-04 NOT STARTED. [Parent evidence](phase-3-verification.md#parent-3-03-integrated-acceptance-2026-11-30).

3-03b implementation (2026-11-30): 3-03a **VERIFIED — CLOSED** after [PR #84](https://github.com/dejul/senkom/pull/84) owner premerge ACCEPT, manual merge `66491369599877a2724c6bbef7a40cb3fdcf8908`, identical head/merge tree, and [exact-merge-SHA CI](https://github.com/dejul/senkom/actions/runs/46371215668) 16/16 PASS, zero skipped. 3-03b remains **WIP — LOCAL ACCEPTANCE PASS; PR CI, OWNER REVIEW, MERGE AND POSTMERGE VERIFICATION PENDING** on `feature/phase-3-03b`. Scope stays player cleanup/error/unsupported codec; carousel, retry and concurrent playback remain 3-04. [Current evidence](phase-3-verification.md#3-03b-player-cleanup-error-and-unsupported-codec-2026-11-30).

3-03a closure integration after SEC-02 (2026-11-30): [PR #85](https://github.com/dejul/senkom/pull/85) manually merged at `b2b0fadb9dae4cffd7c9f538f2e0367e1b4ee997` after owner COMMENTED review and explicit ACCEPT of exact head `41f5af7f10f775025be8bb2c7632f833a4cda694`; reviewed/merged tree `1b8f8b69d82c8e020de9ea4fa8dc5ff01df49663`. [Exact-head CI 46343144827](https://github.com/dejul/senkom/actions/runs/46343144827) and [exact-merge-SHA CI 46344902545](https://github.com/dejul/senkom/actions/runs/46344902545) passed 16/16 mandatory, zero skipped. Composer audit now PASS. Four Symfony production transitive packages received targeted 8.1.12 patches in `apps/api/composer.lock`; no manifest, source or test change. This resolves five advisories that blocked PR #84's old head. Security-patched `origin/main` is integrated into existing [PR #84](https://github.com/dejul/senkom/pull/84), whose diff remains three documentation files. Documentation content and branch integration COMPLETE; fresh exact-head PR #84 CI, owner review/manual merge and postmerge verification PENDING. Current 3-03a matrix remains 27/28 satisfied, criterion 28 PENDING; 3-03b NOT STARTED. [Integrated evidence](phase-3-verification.md#3-03a-closure-integration-after-sec-02-2026-11-30).

3-03a final documentation closure (2026-11-30): PR #83 merged at `d6c7122fe81c0dca501189ee1b826bbc8c9d8380`; reviewed head/merge tree `58a242716c3fac9d9d88c0676171a9822a02c606`, [exact-head CI 45769310833](https://github.com/dejul/senkom/actions/runs/45769310833) and [exact-merge-SHA CI 45771605629](https://github.com/dejul/senkom/actions/runs/45771605629) each PASS 16/16 mandatory, zero skipped. Owner reviewed exact head before manual merge, COMMENTED and separately recorded ACCEPT; no formal APPROVED event claimed. F1/F1-01/F2 technically resolved. PR #81 one-time disposition remains exclusive to #81. PR #82 premerge protected-path review was NOT PERFORMED; owner completed postmerge review, accepted resulting implementation, and authorized a separate PR #82-only historical disposition. This records accepted historical noncompliance, not retrospective compliance, general waiver, or precedent. Technical acceptance PASSED; documentation content completed on `docs/phase-3-03a-closure`; final integration, closure PR exact-head CI, owner review/manual merge and postmerge verification PENDING. Current criteria 1–27 PASS (27 through explicit disposition), 28 PENDING; after closure merge/postmerge verification target 1–28 PASS. MediaMTX unrelated-path HTTP 500 remains WARN; operational limits remain NOT RUN. 3-03a WIP; 3-03b NOT STARTED. See [final closure evidence](phase-3-verification.md#3-03a-final-documentation-closure-2026-11-30).

3-03a-R2a (2026-11-26): PR #83 premerge technical review found unrestricted OpenAPI `date-time` allowed announced leap seconds while Electron rejected `:60`. Owner authorized a playback-only RFC 3339 timestamp subset excluding leap seconds. Inline `issuedAt`/`expiresAt` schemas now enforce ordinary seconds while preserving offsets, fractional seconds and lowercase `t`/`z`; focused Ajv and Laravel response tests cover contract and producer. F1-01 corrected locally, F2 unchanged. Prior PR #83 head `d20fe0985399d6606b2c5e19f9ec12eaff8d805b` passed [exact-head CI 45757483337](https://github.com/dejul/senkom/actions/runs/45757483337) 16/16 mandatory, zero skipped; R2a new-head CI and owner review pending at source commit. PR #81 exception applies only to #81; PR #82 disposition remains UNRESOLVED. MediaMTX unknown-path HTTP 500 remains WARN. 3-03a WIP; 3-03b NOT STARTED. See [R2a verification](phase-3-verification.md#3-03a-r2a-playback-timestamp-contract-alignment-2026-11-26).

Parent 3-02 closure gate: children 3-02a/b/c VERIFIED. PR #78 merge `b1a9d6bafbec5c72f3d00105ef78aa7613460995` and PR #79 merge `bec7c3a34fe0ab8a374df6b3b6b9127975eadb34` each passed exact-merge-SHA CI 16/16 mandatory, zero skipped, Composer audit PASS. Four PR #78 technical findings were corrected in PR #79; owner accepted technical evidence and synthetic lab limits. Both PRs lacked required completed premerge owner review; owner accepted separate one-time postmerge exception dispositions without claiming historical compliance. Parent 3-02 technical acceptance PASS; closure PR and its CI/review/merge remain pending. 3-03a NOT STARTED. See [Phase 3 verification](phase-3-verification.md#parent-3-02-final-acceptance-and-workflow-reconciliation-2026-11-25).

Earlier checkpoint: Phase 2 CLOSED; Parent 3-01 and children 3-02a/b/c VERIFIED. PR #77 closure merge `2f9c4b7f7aa075afac4e8f308d1c5a83b668126c` and exact-SHA postmerge CI `45520526340` passed 16/16 mandatory, zero skipped, Composer audit PASS. Current Parent 3-02 status is stated above.

## Keadaan terverifikasi dari dokumen terakhir

- Phase 0 dan 1 selesai secara lokal; UAT empat monitor fisik masih terbuka.
- **2A-00 VERIFIED** (HTTP 500 session dan Composer strict telah diperbaiki); **jangan ulangi**.
- 2A-01 sampai 2A-11 masih **WIP** menurut audit, walaupun banyak kode sudah ada. Status child WIP di bawah berarti **belum diverifikasi secara independen**, bukan berarti belum ada implementasi.
- Phase 2B/2C and children 3-01/3-02a/3-02b/3-02c are verified. Parent 3-02 remains WIP. Phase 4/5 are not started and require separate approval.
- Status historis di bawah mengikuti rencana awal; gunakan current state dan checkpoint/verifikasi Phase 3 untuk bukti repository terbaru.

## Aturan eksekusi yang menghemat konteks

1. **Satu micro-batch per prompt**. Jangan mengerjakan sibling atau parent gate otomatis. Baca checkpoint, audit WIP, dan hanya potongan spesifikasi/kontrak yang terkait. Jika butuh konteks lebih luas, buka bagian yang relevan, bukan seluruh repository secara rekursif.
2. Target **25–60 menit** per micro-batch, maksimum perencanaan **90 menit** termasuk test dan handoff. Estimasi tidak menjamin pemakaian kuota. Gunakan reasoning Medium untuk rutin; High untuk debugging/invariants; Extra High hanya bila benar-benar perlu.
3. **Batas pengamanan:** setelah 45 menit evaluasi sisa scope; setelah 60 menit mulai checkpoint jika gate berisiko; paling lambat 90 menit hentikan sesi dengan status akurat. Jangan mengandalkan kemampuan Codex membaca meter kuota 5 jam.
4. **Sebelum edit:** `git status` (atau inventaris aman bila repo belum memiliki commit), baca `docs/phase-2-checkpoint.md`/checkpoint fase, cari file dan tes existing. Jangan mengulang kode yang benar. Repo tercatat belum punya commit/remote; jangan membuat asumsi clean git history.
5. **Test bertingkat:** micro-batch = tes terfokus + lint/typecheck pada modul yang berubah. Jika API/schema berubah, jalankan contract generation/check. Parent gate = seluruh suite dan smoke yang relevan. Jangan menghapus, melonggarkan, atau skip tes untuk memperoleh status VERIFIED.
6. **Database:** hanya MySQL testing yang telah diverifikasi executable/port/datadir-nya; migration down di DB disposable khusus. Jangan menjalankan `migrate:fresh` pada database tidak terverifikasi.
7. **Checkpoint wajib setiap micro-batch:** ID, status, file diubah, tes/exit code, error, hasil dan langkah pertama berikutnya. Catat pada `docs/phase-N-verification.md` dan checkpoint; ubah approval hanya untuk gate yang benar-benar tercapai.
8. **Gate parent:** `2A-01` dianggap VERIFIED setelah 2A-01a/b/c VERIFIED dan acceptance criteria asli terbukti. Aturan yang sama berlaku untuk setiap ID induk. Gate subphase/fase tetap mengikuti dokumen lama.
9. Jika tugas memerlukan sertifikat signing, hardware empat monitor, gateway aktual, atau soak terjadwal, tandai BLOCKED dan pisahkan implementasi yang bisa diuji secara sintetis dari acceptance hardware.
10. **Tidak ada deploy, release, install produksi, pengubahan jaringan atau akses secret** tanpa izin eksplisit. Jangan mengubah desktop menjadi editor; jangan menganggap status manual sebagai telemetry.

## Aturan dependensi dan status

- Kerjakan urutan micro-batch dalam parent; parent berikutnya hanya dimulai setelah parent sebelumnya VERIFIED, kecuali dependency eksplisit pada source of truth membolehkan paralel.
- `VERIFIED` berarti gate terbukti oleh tes yang benar-benar dijalankan; `WIP` artinya pekerjaan existing belum lengkap/belum diverifikasi; `INCOMPLETE` berarti sesi berhenti; `BLOCKED` berarti prasyarat eksternal belum ada.
- Status `BLOCKED` pada future hardware/signing adalah **risiko prasyarat yang diproyeksikan**, bukan hasil uji gagal. Sesuaikan ketika prasyarat tersedia.
- `2A-11b` membuka 2B, `2B-09b` membuka 2C, `2C-05b` menutup Phase 2. Phase 3, 4, 5 memerlukan approval terpisah.

## Daftar micro-batch dan gate yang harus dibuktikan

### Phase 2A — Database dan API

| Micro-batch | Pekerjaan tunggal                                           | Status awal* | Bukti minimal / exit gate                                                           |
| ----------- | ----------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------- |
| `2A-00`     | Recovery WIP, HTTP 500, Composer                            | VERIFIED     | Bukti historis dalam laporan 2A-00; tidak diulang                                   |
| `2A-01a`    | Audit migration/model site-device-port dan metadata         | WIP          | Matriks FK, unique, public/private field; tanpa perubahan besar                     |
| `2A-01b`    | Migrate dari database kosong + rollback disposable          | WIP          | Up/down lulus; tidak menyentuh senkom_test yang digunakan smoke                     |
| `2A-01c`    | DEMO seed, geography, cross-map FK dan isolasi metadata     | WIP          | Tes positif/negatif; parent 2A-01 gate                                              |
| `2A-02a`    | Audit kabel FO, subtype, segmen dan kapasitas               | WIP          | Kapasitas/identitas/endpoint; catat kebutuhan parent cable bila kontrak belum jelas |
| `2A-02b`    | Core numbering, unique, status, batas kapasitas             | WIP          | Duplicate/out-of-range/faulty core ditolak                                          |
| `2A-02c`    | Terminasi ke port dan aturan end-side                       | WIP          | Salah port/site/end-side ditolak                                                    |
| `2A-02d`    | Splice, closure, ambiguity dan lintas-site                  | WIP          | Splice ambigu, collision, invalid closure ditolak                                   |
| `2A-03a`    | Logical link Ring A/B dan ordered segments                  | WIP          | Sequence/path valid dan arah konsisten                                              |
| `2A-03b`    | Kontinuitas FO end-to-end dan terminasi                     | WIP          | Path putus/salah ujung ditolak                                                      |
| `2A-03c`    | Konflik alokasi, status core, konflik port                  | WIP          | Tidak ada alokasi palsu; faulty/unknown diuji                                       |
| `2A-04a`    | Power cable, subtype dan terminal                           | WIP          | Power vs FO terpisah; jenis port benar                                              |
| `2A-04b`    | Circuit source/load, main/backup, urutan kabel              | WIP          | Path terputus/UPS/source/load salah ditolak                                         |
| `2A-04c`    | Corridor dan keanggotaan kabel eksplisit                    | WIP          | Shared corridor tidak disimpulkan dari layout                                       |
| `2A-05a`    | Admin session, login/logout, CSRF dan CORS                  | WIP          | HTTP cookie/401/419/origin dan Secure cookie diuji                                  |
| `2A-05b`    | RBAC lintas-map, editor/publisher/admin                     | WIP          | 403 untuk write viewer dan scope salah                                              |
| `2A-05c`    | Viewer token provisioning, expiry/revoke, audit, rate-limit | WIP          | CLI + HTTP; secret tak bocor; 429 diuji                                             |
| `2A-06a`    | Audit CRUD inventory dan error/pagination envelope          | WIP          | Matriks endpoint-resource, gap nyata teridentifikasi                                |
| `2A-06b`    | Perbaiki OpenAPI CablePatch oneOf dan generated types       | WIP          | PATCH common-only valid tanpa ambiguitas; contract tests                            |
| `2A-06c`    | CRUD site/device/port + referential delete                  | WIP          | Positif/negatif, FK, audit, pagination                                              |
| `2A-06d`    | CRUD FO/logical/Power/corridor + atomic failure             | WIP          | Setiap resource dan rollback transaksi teruji                                       |
| `2A-07a`    | Layout node/edge round-trip dan waypoint                    | WIP          | GET/PUT mempertahankan properti; ID valid                                           |
| `2A-07b`    | Optimistic concurrency dua editor melalui HTTP              | WIP          | If-Match, 409/428; tanpa lost update                                                |
| `2A-08a`    | Validasi draft domain lengkap                               | WIP          | Draft invalid ditolak dengan error aman                                             |
| `2A-08b`    | Publish snapshot immutable, pointer dan audit atomik        | WIP          | Failure injection pada commit/audit; pointer lama aman                              |
| `2A-09a`    | History/list/detail revision dan map scope                  | WIP          | Immutable dan authorization lintas-map                                              |
| `2A-09b`    | Rollback terotorisasi + failure injection                   | WIP          | Pointer atomik; snapshot/audit tidak diubah                                         |
| `2A-10a`    | Viewer published map, metadata aman, auth scope             | WIP          | Viewer tidak melihat draft/secret/write                                             |
| `2A-10b`    | ETag/304/checksum exact bytes                               | WIP          | 200/304 dan hash payload benar                                                      |
| `2A-10c`    | Negosiasi schema v1/v2 dan corrupted snapshot               | WIP          | 406/compatibility dan failure aman                                                  |
| `2A-11a`    | Dokumentasi DB/API, provisioning dan clean setup            | WIP          | Runbook + clean checkout/test DB reproducible                                       |
| `2A-11b`    | Gate 2A: full backend/contract/HTTP/Electron regression     | WIP          | Semua child 2A VERIFIED; laporan dan approval 2A                                    |

### Phase 2B — Web Admin visual editor

| Micro-batch | Pekerjaan tunggal                                   | Status awal* | Bukti minimal / exit gate                                |
| ----------- | --------------------------------------------------- | ------------ | -------------------------------------------------------- |
| `2B-01a`    | Typed API client, session/CSRF dan error mapping    | NOT STARTED  | Login/logout nyata; tidak ada token admin localStorage   |
| `2B-01b`    | Shell sidebar/canvas/properties + role states       | NOT STARTED  | Unauthorized/403 dan navigasi diuji                      |
| `2B-02a`    | Read-only canvas SVG, fit/zoom/pan/grid             | NOT STARTED  | Snapshot published/draft sesuai role; viewport responsif |
| `2B-02b`    | Layer, search/select, label/symbol, keyboard        | NOT STARTED  | Aksesibilitas dan kontrol fokus diuji                    |
| `2B-03a`    | Create/select/move site node, snap-to-grid          | NOT STARTED  | Drag tunggal commit sekali, bukan setiap pointermove     |
| `2B-03b`    | Edit properties, delete confirm, undo/redo node     | NOT STARTED  | Undo/redo pointer+keyboard dan dirty state               |
| `2B-04a`    | Create edge, orthogonal route dan endpoint binding  | NOT STARTED  | Edge mengikuti node tanpa mengubah konektivitas fisik    |
| `2B-04b`    | Waypoint editing, edge delete, undo/redo            | NOT STARTED  | Cancel/undo memulihkan visual                            |
| `2B-05a`    | Form devices/ports dan referential validation       | NOT STARTED  | API IDs dan error relasi tampil                          |
| `2B-05b`    | Form FO cable/core/termination/splice               | NOT STARTED  | Tidak menyimpulkan splice dari persilangan               |
| `2B-05c`    | Form logical Ring A/B + alokasi                     | NOT STARTED  | Konflik path/core terlihat jelas                         |
| `2B-06a`    | Form Power source/load/main/backup                  | NOT STARTED  | Validasi terminal dan supply type                        |
| `2B-06b`    | Form corridor/shared-route                          | NOT STARTED  | Tidak otomatis mengubah sirkuit dari layout              |
| `2B-07a`    | Save draft, dirty state, request failure            | NOT STARTED  | Draft tetap lokal jika save gagal                        |
| `2B-07b`    | Validate/publish dan error detail                   | NOT STARTED  | Role gate dan invalid draft                              |
| `2B-07c`    | Concurrent editing, 409 conflict recovery           | NOT STARTED  | Tidak membuang perubahan lokal                           |
| `2B-08a`    | Published preview/history                           | NOT STARTED  | Preview immutable terpisah dari draft                    |
| `2B-08b`    | Rollback UI confirmation dan role                   | NOT STARTED  | Audit dan akses role teruji                              |
| `2B-09a`    | E2E editor→draft→validate→publish dengan API nyata  | NOT STARTED  | Flow lengkap dan negative tests                          |
| `2B-09b`    | Gate 2B: UI regression, responsive screenshots, SOP | NOT STARTED  | Full UI/backend/contract tests dan approval              |

### Phase 2C — Desktop API synchronization

| Micro-batch | Pekerjaan tunggal                              | Status awal* | Bukti minimal / exit gate                   |
| ----------- | ---------------------------------------------- | ------------ | ------------------------------------------- |
| `2C-01a`    | Main-process API origin provisioning/allowlist | NOT STARTED  | HTTPS, redirect/origin invalid ditolak      |
| `2C-01b`    | Viewer token OS-protection, IPC/log redaction  | NOT STARTED  | Token tak mencapai renderer                 |
| `2C-02a`    | HTTP published fetch + ETag/304 + guard        | VERIFIED     | Timeout/abort/size/304 teruji               |
| `2C-02b`    | Checksum/schema compatibility validation       | VERIFIED     | Hash mismatch dan unknown schema ditolak    |
| `2C-03a`    | Cache restore dan atomic disk write            | VERIFIED     | Corrupt/write fail mempertahankan last good |
| `2C-03b`    | Hot swap revision dan schema-compatible render | VERIFIED     | Peta tidak blank; view-only tetap           |
| `2C-04a`    | Scheduler sync no-overlap, backoff/jitter      | VERIFIED     | Tidak membuat request storm                 |
| `2C-04b`    | Offline/STALE/last-sync dan reconnect          | VERIFIED     | API outage/recovery; carousel tetap         |
| `2C-05a`    | E2E publish→desktop dan failure matrix         | VERIFIED     | Snapshot lama sampai publish; swap atomik   |
| `2C-05b`    | Gate Phase 2 full regression + docs            | VERIFIED     | 2A/2B/2C gates, Electron smoke, approval    |

Parent 2C-04 VERIFIED — CLOSED: PR gate #60 merge `cccbc7a308c01821623296bad5a9bea17dc24209`, CI postmerge `44712007958` PASS 16/16 mandatory, 0 skip; PR closure #61 merge `9c3656001eb333ecb9f0cef45696f89792d4de8a`, CI postmerge `45106004707` PASS 16/16 mandatory, 0 skip. 2C-05a VERIFIED setelah PR #63 merge `0d7ddc1b8d6d9bf35f0ca0ca725e4a5d233bb351` dan CI postmerge `45117877882` PASS 16/16 mandatory, 0 skip. 2C-05b VERIFIED; Parent 2C-05 dan Phase 2 VERIFIED — CLOSED setelah PR #65 merge `35dfad3e7e0b991fb461456fff31c77c2a12d1fe` dan CI postmerge `45123709771` PASS 16/16 mandatory, 0 skip. UAT empat monitor fisik NOT RUN; Phase 3 READY — NOT STARTED, perlu approval terpisah.

### Kriteria wajib 2C-02a — realignment Option B disetujui 2026-11-19

Parent 2C-01 mencakup provisi dan isolasi keamanan origin/token, bukan timeout atau batas respons HTTP. Konflik dengan scope parent lama diselesaikan melalui revisi `docs/codegen-plan.md`: fetch published belum ada pada 2C-01; kedua kontrol berlaku sebelum fetch pertama pada 2C-02a. Parent 2C-01 harus VERIFIED berdasarkan kriteria revisi sebelum 2C-02a dimulai.

- **Request timeout:** setiap request HTTP yang berlaku memiliki batas waktu hingga; request menggantung tidak menunggu tanpa akhir; kegagalan timeout ditangani aman; pembatalan/abort diuji; timeout tidak boleh mematikan validasi origin, redirect, atau keamanan lain.
- **Batas ukuran respons:** setiap body HTTP memiliki batas byte hingga; respons berlebih ditolak; pembacaan stream dibatasi saat membaca, termasuk saat `Content-Length` hilang atau menyesatkan; satu respons tidak boleh menyebabkan pertumbuhan memori tanpa batas; kegagalan diuji.
- Kontrol berlaku untuk seluruh jalur fetch published yang disetujui dan tidak dapat dilewati dengan penanganan respons alternatif. Fetch HTTP published atau sinkronisasi tidak boleh dikirim sampai kedua kontrol diimplementasi dan diverifikasi. Keduanya wajib, bukan opsional.

### Phase 3 — CCTV media gateway

| Micro-batch | Pekerjaan tunggal                             | Status awal*       | Bukti minimal / exit gate                                                                                                          |
| ----------- | --------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `3-01a`     | Gateway selection and lab config (no secrets) | VERIFIED           | Version/codec/transport documented                                                                                                 |
| `3-01b`     | One synthetic stream via WebRTC/HLS           | VERIFIED           | Browser harness, PR CI and postmerge CI pass                                                                                       |
| `3-02a`     | Private camera source storage + secret canary | VERIFIED           | Viewer metadata contains no RTSP secret                                                                                            |
| `3-02b`     | Admin camera form + RBAC                      | VERIFIED           | PR #75 merge `fd9c6a02fa14959c1b787bd3dbebf2b060d1f1c2`; CI `45338767751` 16/16, zero skipped                                      |
| `3-02c`     | Scoped short-lived playback session           | VERIFIED           | PR #77 merge `2f9c4b7f7aa075afac4e8f308d1c5a83b668126c`; exact-SHA CI `45520526340` 16/16 PASS, zero skipped, Composer audit PASS. |
| `3-03a`     | Single player happy path + loading/live       | VERIFIED — CLOSED  | [PR #84 exact-merge-SHA CI](https://github.com/dejul/senkom/actions/runs/46371215668) 16/16 PASS, zero skipped                     |
| `3-03b`     | Player cleanup/error/unsupported codec        | VERIFIED — CLOSED  | [PR #86 exact-merge-SHA CI](https://github.com/dejul/senkom/actions/runs/46384169176) 16/16 PASS, zero skipped                     |
| `3-04a`     | Carousel visible-only stream lifecycle        | VERIFIED — CLOSED  | [PR #88 exact-merge-SHA CI](https://github.com/dejul/senkom/actions/runs/46541208154) 16/16 PASS, zero skipped                     |
| `3-04b`     | Focused view/pause/restore                    | VERIFIED — CLOSED  | PR #90 closure merge `70b3518a64fe6b0cbf45d1f50f6ade7f7afd3c5a`; CI `46576463348` 16/16 PASS, zero skipped                         |
| `3-04c`     | Per-camera retry/backoff/isolation            | VERIFIED — CLOSED  | PR #92 closure merge `eff589179582a17c7ab2aa0559b1f0d74d8df181`; CI `46612855273` 16/16 PASS, zero skipped                         |
| `3-05a`     | Lab metrics harness + stream-count sweep      | POSTMERGE VERIFIED | PR #94 merge `a8e492bdce5c5fae3c5360cbb54771625f087864`; exact-merge CI `46832654451` 16/16 PASS, zero skipped; closure PR pending |
| `3-05b`     | Target PC benchmark and capacity decision     | BLOCKED            | Requires target hardware, actual evidence                                                                                          |
| `3-06a`     | Gateway outage/reconnect/expiry regression    | NOT STARTED        | Failure matrix passes; evaluate design, placement, and acceptance for active-session revocation. No implementation scope approved. |
| `3-06b`     | Gate Phase 3 runbook and acceptance           | NOT STARTED        | No unmeasured hardware claim                                                                                                       |

3-01a VERIFIED melalui PR #68 merge `f20f5bb88210c3cffb5bdd9248dec3f8a9eed998`; CI PR `45131572484` dan CI postmerge `45133582969` PASS 16/16 mandatory, 0 skip. 3-01b VERIFIED melalui PR #70 merge `4cd01973a76ad695ebea93f9495b92d50f0801ff`; CI PR `45161863658` dan postmerge `45163520055` PASS 16/16 mandatory, 0 skip. Invalid HLS path mengembalikan HTTP 500 dengan rejection eksplisit pada MediaMTX 1.21.4 dan tetap dicatat WARN. Detail pada [verifikasi 3-01b](phase-3-verification.md#3-01b-persisted-harness-finalization-2026-11-23). Parent 3-01 closure direkam di [verifikasi Phase 3](phase-3-verification.md#parent-3-01-closure-2026-11-24). Status/evidence terkini 3-02a: [verifikasi Phase 3](phase-3-verification.md#3-02a--private-cctv-source-storage-encryption--map-isolation-2026-11-24).

### Kontrak deployment NVD dan bukti Phase 3 mendatang

Keputusan owner setelah PR #100: PC SENKOM existing dengan Windows Extend Display,
satu monitor operator dan satu logical display khusus input NVD. NVD existing
(dipahami Dahua; model/firmware belum dibuktikan) mendistribusikan satu canvas
SENKOM fullscreen ke empat monitor fisik 2x2. HDMI diharapkan; konektor, sinyal,
mode input, enumerasi, refresh, mapping, scaling dan keterbacaan fisik belum
diverifikasi. Display 1/2 hanya label konseptual, bukan identitas stabil. NVD
menangani output fisik; PC tetap decode/render CCTV. Direct multi-display spanning
yang sudah terverifikasi tetap alternatif. Tidak ada SDK NVD, capture, encoding,
streaming desktop atau segmentasi fisik dalam scope.

Adaptasi Electron kelak, dengan izin terpisah, harus menyediakan pemilihan target
eksplisit dan pilihan operator tersimpan; window fullscreen terkurung pada bounds
target termasuk koordinat negatif; perubahan DPI/resolusi dan diagnostik; serta
matching aman setelah restart PC, reconnect NVD atau perubahan EDID. Nomor/urutan
display dan Electron ID saja tidak cukup. Matching ambigu perlu resolusi eksplisit.
Hilangnya target tidak boleh diam-diam memindahkan fullscreen ke monitor operator;
fallback dan restorasi harus aman serta deterministik. UX pemilihan, fallback dan
restorasi tepatnya masih keputusan owner. Regresi mode spanning existing wajib.

3-05a VERIFIED — CLOSED tetap berdasar pengukuran development PC 0/1/2/4;
delapan NOT MEASURED. Syarat baru berlaku prospektif dan tidak mengubah penerimaan
historis. 3-05b BLOCKED tetap memerlukan pengukuran compute/playback PC SENKOM
target dan bukti rendering pada logical display tujuan, atau konfigurasi ekuivalen
yang disetujui owner. Uji compute terisolasi boleh dilakukan mandiri, tetapi
tidak menggantikan bukti rendering deployment. Parent 3-05 NOT STARTED. Empat
monitor fisik NVD tidak memperbesar viewport CSS. Syarat minimal tetap delapan
substream **simultan terlihat**; kamera terdaftar/player hidden/off-page bukan
bukti kapasitas. Pertahankan visible-only/focused ownership, retry, cleanup dan
isolasi kegagalan kamera. Default kini empat slot; delapan tile nominal 260 CSS px
dan tujuh gap 12 px memerlukan 2164 CSS px sebelum padding. Ini batas layout saat
ini, bukan syarat resolusi atau 4K permanen. Opsi perubahan layout perlu izin baru.

Benchmark target mendatang mencatat commit/tree source bersih, ID run dan artefak
mentah unik; identitas PC, Windows build, CPU/logical processor, RAM, GPU/driver;
identitas/bounds/resolusi/refresh/DPI logical display; viewport renderer dan
carousel, jumlah slot, player terlihat dan ownership; progres frame, CPU/memori,
bukti GPU dengan batas atribusi, serta cleanup. Sweep 0/1/2/4/8 dipertahankan
bila berlaku. Guard lebar maksimum video-controller dalam harness kini belum
membuktikan lebar viewport display terpilih; adaptasi harness perlu izin terpisah.
Tidak ada threshold/durasi baru, klaim atribusi adapter GPU atau reliabilitas
berkelanjutan dari sampel pendek.

3-06a VERIFIED — CLOSED melalui PR #99/#100; bukti regresi dan keamanan, artefak,
timeout 360.000 ms, headroom 1.653/4.198 ms, WARN MediaMTX HTTP 500 invalid-path,
dan keputusan active-session revocation desain saja tetap utuh. 3-06b NOT STARTED.
Runbook kelak mencakup peran PC/NVD, Extend Display, monitor operator, target dan
fullscreen, input/mapping NVD 2x2, startup/shutdown, Admin Web, MediaMTX/playback,
offline, diagnostik, batas keamanan, eskalasi, kehilangan/pemulihan display dan
restorasi scene CCTV. Draft dapat dibuat sebelum parent 3-05 hanya atas izin
terpisah; acceptance formal tetap mengikuti gate parent. Phase 3 tetap WIP.

Urutan terkendali: kontrak dokumentasi; izin adaptasi Electron/harness; kesiapan
infrastruktur dan proof of concept fisik; benchmark PC target; parent 3-05;
3-06b; acceptance Phase 3; izin fase berikutnya. Software mock/development PC
dapat berjalan paralel bila prasyarat terpenuhi, tetapi tidak membuktikan NVD.
Fakta hardware yang diperlukan untuk keputusan spesifik tetap menahan keputusan
itu, tanpa memblokir seluruh pengembangan lokal.

### Phase 4 — Windows installer and controlled update

| Micro-batch | Pekerjaan tunggal                             | Status awal* | Bukti minimal / exit gate                            |
| ----------- | --------------------------------------------- | ------------ | ---------------------------------------------------- |
| `4-01a`     | NSIS packaging/version metadata               | NOT STARTED  | Installer built in lab                               |
| `4-01b`     | Install/uninstall and userData preservation   | NOT STARTED  | Preload/assets/config/cache remain correct           |
| `4-02a`     | Signing prerequisites/CI secret handling      | BLOCKED      | Certificate and secret store needed for real signing |
| `4-02b`     | Signed/invalid package verification           | BLOCKED      | Real signature tests when certificate available      |
| `4-03a`     | Stable/testing release feed in lab            | NOT STARTED  | No auto channel switching                            |
| `4-03b`     | Manifest compatibility/version policy         | NOT STARTED  | Incompatible/invalid metadata rejected               |
| `4-04a`     | Main-process update check/status              | NOT STARTED  | No install triggered                                 |
| `4-04b`     | Download retry/resume and integrity           | NOT STARTED  | Interrupted/corrupt rejected                         |
| `4-05a`     | Maintenance window and admin install gate     | NOT STARTED  | Ordinary quit does not install                       |
| `4-05b`     | Backup and patch/minor install rehearsal      | NOT STARTED  | Cache/config preserved and restart authorized        |
| `4-06a`     | Major approval + API/schema compatibility     | NOT STARTED  | Major blocked without explicit approval              |
| `4-06b`     | Manual rollback previous signed stable        | BLOCKED      | Needs signed previous installer and lab VM           |
| `4-06c`     | Startup failure/downgrade recovery tests      | NOT STARTED  | No data loss, unsafe downgrade denied                |
| `4-07a`     | Release CI/testing channel and failure matrix | NOT STARTED  | No production publish                                |
| `4-07b`     | Gate Phase 4 SOP/signing/install/rollback     | NOT STARTED  | Signed evidence and approval                         |

Pada deployment NVD, gate 4-01/4-05/4-06/4-07 kelak memverifikasi konfigurasi
target tersimpan dalam userData, first launch aman, restart/update/rollback
kompatibel, target hilang ditangani aman, restorasi setelah update dan maintenance
gate tetap berlaku. Format/UX belum ditetapkan. Phase 4 NOT STARTED.

### Phase 5 — Hardening and acceptance

| Micro-batch | Pekerjaan tunggal                            | Status awal* | Bukti minimal / exit gate                |
| ----------- | -------------------------------------------- | ------------ | ---------------------------------------- |
| `5-01a`     | Structured log rotation/retention/redaction  | NOT STARTED  | No secrets in logs                       |
| `5-01b`     | Health/recovery/crash-loop/disk/permission   | NOT STARTED  | Negative failure tests                   |
| `5-02a`     | Windows autostart lab setup and disable      | NOT STARTED  | After-login, not Session 0               |
| `5-02b`     | Supervisor restart/reboot/hotkey recovery    | NOT STARTED  | Crash loop limited; uninstall possible   |
| `5-03a`     | Benchmark dataset and repeatable harness     | NOT STARTED  | 100 sites/300 edges baseline             |
| `5-03b`     | Target PC FPS/startup/GPU with CCTV          | BLOCKED      | Hardware and stream test evidence        |
| `5-03c`     | Measured bottleneck optimization and recheck | NOT STARTED  | Only if measurement warrants             |
| `5-04a`     | Four-monitor geometry/DPI/bezel UAT          | BLOCKED      | Physical PC + operator required          |
| `5-04b`     | Reconnect/sleep/taskbar/fallback UAT         | BLOCKED      | Physical PC + operator required          |
| `5-05a`     | Soak protocol/harness/metrics collection     | NOT STARTED  | Short dry-run passes                     |
| `5-05b`     | Outage/power-loss/recovery drill plan        | NOT STARTED  | Safe lab procedure and operator approval |
| `5-06a`     | Collect and classify scheduled soak evidence | BLOCKED      | Requires completed external soak run     |
| `5-06b`     | Fix and reverify reproducible soak failures  | NOT STARTED  | Only from measured failures              |
| `5-07a`     | Security/regression/release evidence review  | NOT STARTED  | All AC and unresolved risks mapped       |
| `5-07b`     | Backup/restore SOP and operator handover     | NOT STARTED  | Dry-run and clear rollback steps         |
| `5-07c`     | Gate V1 acceptance/deployment checklist      | NOT STARTED  | Explicit acceptance; no automatic deploy |

*Status awal di atas adalah **status perencanaan**, bukan hasil eksekusi setiap micro-batch. Untuk 2A, validasi WIP terhadap kode dan matriks audit sebelum mengubahnya.

Untuk topologi utama, 5-03 mengukur resource, playback, startup dan performa
berkelanjutan pada PC target beserta konfigurasi logical display tujuan. 5-04
memverifikasi dua logical display Windows (operator dan input NVD), satu canvas
fullscreen, dan empat **monitor fisik** output NVD, bukan empat logical display.
UAT aktual mencakup penempatan target, kebebasan monitor operator, mapping 2x2,
aspek/crop/overscan, teks, garis FO/Power, simbol dan tile CCTV, seam/bezel,
perubahan DPI/resolusi, kehilangan input/display, reconnect, restart NVD, reboot
PC, fallback dan restorasi target serta scene CCTV. Kegagalan monitor output NVD
mungkin tidak menghasilkan event display Electron; telemetry fisik tidak diklaim.
Direct-display tetap skenario alternatif bila berlaku. Soak, recovery dan
acceptance 5-05 hingga 5-07 tetap wajib. Phase 5 NOT STARTED.

## Parent-gate mapping

| Parent gate | Children wajib                         | Kondisi tambahan                                          |
| ----------- | -------------------------------------- | --------------------------------------------------------- |
| `2A-01`     | `2A-01a`, `2A-01b`, `2A-01c`           | Acceptance criteria dan test gate parent asli tetap wajib |
| `2A-02`     | `2A-02a`, `2A-02b`, `2A-02c`, `2A-02d` | Acceptance criteria dan test gate parent asli tetap wajib |
| `2A-03`     | `2A-03a`, `2A-03b`, `2A-03c`           | Acceptance criteria dan test gate parent asli tetap wajib |
| `2A-04`     | `2A-04a`, `2A-04b`, `2A-04c`           | Acceptance criteria dan test gate parent asli tetap wajib |
| `2A-05`     | `2A-05a`, `2A-05b`, `2A-05c`           | Acceptance criteria dan test gate parent asli tetap wajib |
| `2A-06`     | `2A-06a`, `2A-06b`, `2A-06c`, `2A-06d` | Acceptance criteria dan test gate parent asli tetap wajib |
| `2A-07`     | `2A-07a`, `2A-07b`                     | Acceptance criteria dan test gate parent asli tetap wajib |
| `2A-08`     | `2A-08a`, `2A-08b`                     | Acceptance criteria dan test gate parent asli tetap wajib |
| `2A-09`     | `2A-09a`, `2A-09b`                     | Acceptance criteria dan test gate parent asli tetap wajib |
| `2A-10`     | `2A-10a`, `2A-10b`, `2A-10c`           | Acceptance criteria dan test gate parent asli tetap wajib |
| `2A-11`     | `2A-11a`, `2A-11b`                     | Acceptance criteria dan test gate parent asli tetap wajib |
| `2B-01`     | `2B-01a`, `2B-01b`                     | Acceptance criteria dan test gate parent asli tetap wajib |
| `2B-02`     | `2B-02a`, `2B-02b`                     | Acceptance criteria dan test gate parent asli tetap wajib |
| `2B-03`     | `2B-03a`, `2B-03b`                     | Acceptance criteria dan test gate parent asli tetap wajib |
| `2B-04`     | `2B-04a`, `2B-04b`                     | Acceptance criteria dan test gate parent asli tetap wajib |
| `2B-05`     | `2B-05a`, `2B-05b`, `2B-05c`           | Acceptance criteria dan test gate parent asli tetap wajib |
| `2B-06`     | `2B-06a`, `2B-06b`                     | Acceptance criteria dan test gate parent asli tetap wajib |
| `2B-07`     | `2B-07a`, `2B-07b`, `2B-07c`           | Acceptance criteria dan test gate parent asli tetap wajib |
| `2B-08`     | `2B-08a`, `2B-08b`                     | Acceptance criteria dan test gate parent asli tetap wajib |
| `2B-09`     | `2B-09a`, `2B-09b`                     | Acceptance criteria dan test gate parent asli tetap wajib |
| `2C-01`     | `2C-01a`, `2C-01b`                     | Acceptance parent revisi Option B wajib                   |
| `2C-02`     | `2C-02a`, `2C-02b`                     | Timeout dan batas respons wajib pada 2C-02a               |
| `2C-03`     | `2C-03a`, `2C-03b`                     | Acceptance criteria dan test gate parent asli tetap wajib |
| `2C-04`     | `2C-04a`, `2C-04b`                     | Acceptance criteria dan test gate parent asli tetap wajib |
| `2C-05`     | `2C-05a`, `2C-05b`                     | Acceptance criteria dan test gate parent asli tetap wajib |
| `3-01`      | `3-01a`, `3-01b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `3-02`      | `3-02a`, `3-02b`, `3-02c`              | Acceptance criteria dan test gate parent asli tetap wajib |
| `3-03`      | `3-03a`, `3-03b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `3-04`      | `3-04a`, `3-04b`, `3-04c`              | Acceptance criteria dan test gate parent asli tetap wajib |
| `3-05`      | `3-05a`, `3-05b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `3-06`      | `3-06a`, `3-06b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `4-01`      | `4-01a`, `4-01b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `4-02`      | `4-02a`, `4-02b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `4-03`      | `4-03a`, `4-03b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `4-04`      | `4-04a`, `4-04b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `4-05`      | `4-05a`, `4-05b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `4-06`      | `4-06a`, `4-06b`, `4-06c`              | Acceptance criteria dan test gate parent asli tetap wajib |
| `4-07`      | `4-07a`, `4-07b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `5-01`      | `5-01a`, `5-01b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `5-02`      | `5-02a`, `5-02b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `5-03`      | `5-03a`, `5-03b`, `5-03c`              | Acceptance criteria dan test gate parent asli tetap wajib |
| `5-04`      | `5-04a`, `5-04b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `5-05`      | `5-05a`, `5-05b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `5-06`      | `5-06a`, `5-06b`                       | Acceptance criteria dan test gate parent asli tetap wajib |
| `5-07`      | `5-07a`, `5-07b`, `5-07c`              | Acceptance criteria dan test gate parent asli tetap wajib |

## Format prompt Codex yang hemat konteks

```text
SENKOM — Jalankan HANYA micro-batch <ID> sesuai docs/codegen-microbatch-plan-v2.md.
Baca docs/phase-2-checkpoint.md (atau checkpoint fase terkait), audit WIP dan
bagian spesifikasi/kontrak yang langsung terkait dengan <ID>. Jangan membaca
seluruh dokumentasi/repository bila tidak diperlukan.
Sebelum edit, inventaris implementasi dan tes yang sudah ada; jangan buat ulang.
Kerjakan hanya satu deliverable dan tes positif/negatif terfokus.
Jangan melakukan full-suite kecuali ini parent/fase gate atau perubahan menuntutnya.
Catat file berubah, perintah, exit code, tes, risiko, dan next step di checkpoint.
Target 25–60 menit, hard stop perencanaan 90 menit. Jika belum lulus, INCOMPLETE.
Jangan lanjut micro-batch berikutnya otomatis.
```

## Catatan sinkronisasi dokumen

1. Setelah disetujui, simpan dokumen ini sebagai `docs/codegen-microbatch-plan-v2.md` di repository. Perbarui `docs/codegen-plan.md` menjadi indeks parent→child atau jadikan dokumen ini source of truth tunggal; jangan menyimpan dua roadmap yang saling bertentangan.
2. Revisi bagian 15–16 spesifikasi: ganti perintah “baca seluruh dokumen” menjadi “baca checkpoint dan bagian source of truth yang relevan; eskalasi bila kontrak lintas modul berubah”. Pertahankan semua acceptance criteria dan security rules.
3. `docs/phase-2-checkpoint.md` tetap menyebut **2A-00 VERIFIED**; next **2A-01a**, bukan mengulang 2A-00 atau langsung menganggap 2A-01 VERIFIED.
4. WIP gap penting dari audit: migration rollback, parent FO segment representation, `CablePatch.oneOf`, auth scope, draft concurrency, publish failure injection, schema negotiation. Jangan hilangkan.
5. UAT fisik, sertifikat signing dan long-running soak tidak boleh ditandai VERIFIED hanya berdasarkan mock atau unit test.
