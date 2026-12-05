# Arsitektur dan batas Phase 0

Catatan ini mempertahankan keputusan foundation. Implementasi desktop sudah mencapai
Phase 1; rincian terbaru ada di [phase-1.md](phase-1.md). Kontrak REST/schema tetap,
bridge viewer ditambahkan terpisah, dan fallback terbaru memakai satu monitor utama
sesuai instruksi pengguna. Updater/API operasional tetap belum aktif.

## Pemahaman spesifikasi

MUST V1: desktop Electron view-only pada satu PC Windows, satu peta FO+Power,
carousel CCTV live di bawah, API Laravel + MySQL, Web Admin
terpisah, RBAC server-side, publikasi revisi, cache tervalidasi, update bertanda tangan,
logging, pengujian, dan SOP. Persentase layout 5/75/17/3 adalah default V1 yang
belum diterapkan di shell fondasi. Asumsi awal empat Windows Extend Display
dipertahankan sebagai mode direct-display alternatif; topologi utama saat ini
ditetapkan pada bagian kontrak deployment di bawah.

SHOULD LATER: SNMP/NMS, alarm/analisis dampak, recording/analytics CCTV, mobile,
multi-tenant, GIS, editor desktop, kendali perangkat dan failover fisik.

TBD: monitor/DPI/bezel, GPU/codec/bandwidth, data aktual, jaringan/TLS, identitas
perusahaan, server update, maintenance, SLA, dan mekanisme persetujuan admin.
Tidak ada TBD yang memblokir build foundation; semua integrasi operasional ditunda.

## Keputusan

1. npm workspaces tanpa orchestrator tambahan. Laravel memiliki Composer lock terpisah.
2. Shell desktop membaca aset build melalui origin lokal `senkom://app/`.
   Preload sandbox hanya expose `getInfo()`. Main memeriksa webContents, main frame,
   URL persis, dan jumlah argumen; tidak ada IPC umum, filesystem API, atau write API.
3. CSP memblokir semua koneksi renderer. Navigasi, window baru, webview, download,
   dan permission ditolak. Phase 1/3 harus menambah allowlist spesifik hanya jika diperlukan.
4. Custom protocol hanya melayani index dan nama aset build; decode/path containment
   menolak traversal. Single-instance lock berlaku. Main tidak menerima URL dari server.
5. Source of truth kontrak API adalah `docs/openapi.json`; snapshot merujuk JSON Schema
   2020-12 di `packages/map-schema/schema/published-map.v1.json`. Tipe API dihasilkan,
   bukan ditulis ulang di frontend. Kontrak IPC lokal bukan model API duplikat.
6. Renderer tidak menerima kredensial, endpoint RTSP, management IP, atau token API.
   Metadata kamera publik hanya ID/nama/site/enabled. Token playback scoped/short-lived
   kelak diterbitkan server; secret permanen tetap backend/gateway/OS secret store.
7. Status inventaris/manual dibedakan dari telemetry. Persilangan garis dan kedekatan
   kabel tidak menghasilkan konektivitas; route corridor harus eksplisit.
8. Laravel tanpa model, migrasi, seed DB, auth, queue, atau CRUD dulu. Database baru
   diperkenalkan Phase 2 beserta migrasi/FK/transaction dan integration tests.
9. Phase 3 / 3-02a stores private CCTV source configuration separately from public
   `Camera` metadata. `camera_sources.source_uri` uses Laravel encryption at rest,
   and its composite map/camera relationship preserves map isolation. The internal
   store has no HTTP secret retrieval route; snapshots and viewer serializers stay unchanged.
   APP_KEY must be protected and backed up: rotating it makes existing ciphertext
   unreadable unless the operator performs a separately approved re-encryption.
   Before gateway provisioning, enforce approved camera CIDR/host and port allowlists,
   validate resolved addresses at connection time against rebinding, deny loopback,
   link-local, multicast and metadata-service ranges, and restrict gateway egress.
10. Phase 3 / 3-02b exposes only allowlisted source status through Admin session
    routes. `system_admin` alone mutates sources; editor/publisher with map grants
    read status. URI writes use the private store and never enter map draft,
    undo/redo, audit details, viewer payload, or published snapshot. Private
    configuration changes take effect independently of map publishing.

## Alur tanggung jawab fase berikutnya

- Backend: RBAC, validasi fisik dan relasi, draft/publish atomik, audit, kamera private.
- Main desktop: HTTPS viewer client, validasi snapshot, atomic cache swap dalam userData,
  OS-backed token protection, display manager, log rotation, update policy.
- Renderer: peta/pemilihan non-editable, indikator stale/offline, playback terbatas.
- Media gateway: RTSP private menuju WebRTC/HLS; tidak menyalin secret ke snapshot.
- Release service: stable/testing terpisah; artifacts signed, maintenance install gate.

Fase 1 memerlukan union bounds yang menerima koordinat negatif, pengecekan cakupan
rectangular, fallback per-display, debounce perubahan display, fingerprint mapping,
mixed DPI, bezel-safe zones, serta hotkey diagnostik/keluar yang terlindungi.
Shell Phase 0 masih window standar; ukuran 1280 x 800 bukan asumsi video wall.

## Risiko dan bukti yang dibutuhkan

| Risiko                                | Bukti yang diperlukan                                           | Fase |
| ------------------------------------- | --------------------------------------------------------------- | ---- |
| Direct-display geometry dan mixed DPI | Unit geometry dan uji perangkat fisik                           | 1, 5 |
| Payload peta tidak dipercaya          | JSON Schema, relasi, batas ukuran HTTP, publish validation      | 0, 2 |
| Cache korup/outage                    | Atomic write/swap, checksum, failure injection, first-run error | 1, 2 |
| Core tersedia palsu                   | Path, termination, splice, allocation constraints               | 2    |
| H.265/GPU decoder/bandwidth           | Gateway spike dan benchmark >=8 substream                       | 3    |
| Update menghentikan monitoring        | Signed testing releases dan maintenance/approval gate           | 4    |
| Rollback kehilangan data              | Reinstall previous stable + restore compatible snapshot         | 4    |

Target startup <=15 detik, offline <=30 detik, 100 site/300 edge dan delapan stream
belum dinyatakan lulus. CI foundation tidak menggantikan hardware acceptance.

## Kontrak deployment saat ini (keputusan owner, setelah Phase 1)

Topologi utama yang dituju memakai PC SENKOM existing dengan Windows Extend Display:
monitor operator sebagai satu logical display dan input NVD existing sebagai satu
logical display khusus video wall. Desktop SENKOM harus fullscreen hanya pada display
NVD terpilih; monitor operator tetap dapat digunakan. NVD, yang dipahami bermerk
Dahua tetapi model/firmware belum diverifikasi, membagikan satu canvas SENKOM utuh
ke empat monitor fisik 2x2. NVD menangani mapping dan scaling output fisik; Electron
tidak membagi canvas per monitor. Label “Display 1/2” hanya konseptual, bukan ID
aplikasi yang stabil. HDMI diharapkan, tetapi konektor, mode input, enumerasi Windows,
resolusi/refresh dan hasil fisik belum diverifikasi. Perbedaan resolusi input/output
tidak menghalangi pilihan arsitektur; crop, aspek, keterbacaan dan bezel tetap perlu UAT.

Windows mengelola logical display; Electron memilih posisi window dan merender peta
FO/Power serta carousel CCTV pada satu viewport; PC tetap melakukan decode/render
stream. NVD hanya mendistribusikan gambar hasil render, bukan mengurangi beban PC
atau memperbesar viewport CSS. Admin Web tetap tempat editing. API Laravel, cache
offline, diagnostik, autentikasi, MediaMTX playback dan batas keamanan tetap berlaku.
Tidak ada integrasi SDK NVD, capture, encoding, streaming desktop atau segmentasi
monitor fisik dalam kontrak ini.

Perilaku software yang sudah terverifikasi adalah union seluruh logical display
valid dengan fallback ke workArea primary saat geometri tidak valid. Direct
multi-display spanning tetap tersedia sebagai mode alternatif; UAT fisik semua
konfigurasinya belum diklaim. Mode khusus NVD belum diimplementasikan. Adaptasi
terpisah kelak harus memilih target secara eksplisit, menyimpan pilihan operator,
mengurung window/fullscreen pada bounds target termasuk koordinat negatif, menangani
perubahan DPI/resolusi, dan menyediakan diagnostik. Identitas target tidak boleh
bergantung hanya pada nomor, urutan enumerasi atau Electron ID. Matching ambigu
memerlukan penyelesaian eksplisit. Kehilangan target tidak boleh diam-diam membuat
fullscreen mengambil monitor operator; fallback dan restorasi harus aman dan
deterministik. UX pemilihan, fallback dan restorasi tepatnya menunggu keputusan owner.
Fallback mode direct-spanning yang sudah ada harus tetap lulus regresi.

Syarat kapasitas tetap sedikitnya delapan substream CCTV **simultan terlihat** pada
PC target; kamera terdaftar, player tersembunyi atau off-page tidak menghitung.
Kapasitas tergantung viewport display terpilih, DPI, carousel dan layout. Profil
sekarang default empat slot; delapan tile nominal 260 CSS px dengan tujuh gap 12 px
memerlukan 2164 CSS px sebelum padding. Angka ini batas implementasi saat ini,
bukan resolusi minimal permanen atau kewajiban input 4K. Opsi layout bila target
tidak memuat delapan tile perlu penilaian dan otorisasi terpisah.

Pengukuran PC target dan rendering logical display adalah gate kapasitas Phase 3;
integrasi input/output NVD dan keterbacaan empat monitor fisik adalah bukti UAT
berbeda. Bukti mock/development PC tidak menggantikan keduanya. Phase 3-05b tetap
BLOCKED, parent 3-05 NOT STARTED, 3-06a VERIFIED — CLOSED, 3-06b NOT STARTED,
Phase 3 WIP, dan Phase 4/5 NOT STARTED. Tidak ada verifikasi fisik NVD saat ini.
