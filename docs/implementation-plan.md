# Implementation Plan — Jualinaja

> Status: draft v0.1 · 5 Desember 2026
> Dokumen terkait: [techstack.md](./techstack.md) · [architecture.md](./architecture.md) · [features.md](./features.md) · [functionalities.md](./functionalities.md)

## 1. Asumsi & batasan perencanaan

| Hal          | Asumsi                                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| Tim          | 2 developer full-stack (1 condong frontend/desain, 1 condong backend/infra) + 1 desainer paruh waktu          |
| Kapasitas    | 5 hari kerja/orang/minggu; 80% untuk fitur, 20% untuk bug, review, dan operasional                            |
| Durasi       | 18 minggu kalender (≈ 26 person-weeks) termasuk buffer 3 minggu                                               |
| Mulai        | Mengikuti keputusan pemilik proyek; semua estimasi relatif                                                    |
| Target rilis | v1.0 pada akhir minggu 18; beta pada minggu 15                                                                |
| Hardware uji | 1 printer 58 mm USB, 1 printer 80 mm Bluetooth, 1 scanner HID, 1 Android mid-range, 1 laptop Windows, 1 Linux |
| Lingkungan   | Staging VPS + lingkungan lokal Docker Compose                                                                 |
| Non-goal     | Multi-tenant SaaS, akuntansi penuh, integrasi marketplace                                                     |

**Prinsip eksekusi**

1. Setiap fase menghasilkan sesuatu yang bisa didemokan dan diuji, bukan hanya kode.
2. Offline sale + cetak + data integrity adalah jalur kritis; fitur lain boleh bergeser.
3. Tidak ada fase yang "menunggu backend" untuk bisa diuji: client memakai SQLite + seed sejak Fase 1.
4. Setiap minggu: demo Jumat, retrospective singkat, update risiko.

## 2. Definition of Done (berlaku semua fase)

- Kode di-review minimal 1 orang; CI hijau (lint, typecheck, unit, E2E terkait).
- Unit test untuk logika uang/pajak/stok; property test untuk perhitungan diskon & alokasi.
- Migrasi DB diuji dari kosong **dan** dari versi sebelumnya.
- Alur utama berfungsi offline; tidak ada regresi pada penjualan.
- Teks UI ada di `id-ID`; string baru memakai i18n key.
- Aksesibilitas dasar: fokus keyboard, label, kontras.
- Dokumentasi diperbarui (ADR untuk keputusan besar, README untuk cara jalan).
- Tidak ada `TODO` tanpa issue; tidak ada secret di repo.
- Feature flag atau setting untuk fitur yang belum siap rilis.

**Gerbang kualitas**

| Gerbang         | Kapan    | Kriteria                                                      |
| --------------- | -------- | ------------------------------------------------------------- |
| G1 — Sale lokal | akhir F2 | Jual tunai + cetak HTML + shift, data bertahan setelah reload |
| G2 — Uang benar | akhir F3 | 100 skenario perhitungan lulus, tidak ada selisih pembulatan  |
| G3 — Sync benar | akhir F4 | Dua client offline → online, tidak ada duplikasi/kehilangan   |
| G4 — Hardware   | akhir F7 | 4 perangkat uji lulus cetak & scan                            |
| G5 — Siap rilis | akhir F8 | Backup/restore teruji, E2E hijau, tidak ada bug kritis        |

## 3. Ringkasan fase

| Fase      | Fokus                           | Durasi        | Person-weeks | Gerbang |
| --------- | ------------------------------- | ------------- | ------------ | ------- |
| F0        | Fondasi repo & tooling          | 1 minggu      | 2            | —       |
| F1        | Domain core + database lokal    | 2 minggu      | 4            | —       |
| F2        | POS inti (v0.1 dogfood)         | 2,5 minggu    | 5            | G1      |
| F3        | Pembayaran, struk, hardware web | 2,5 minggu    | 5            | G2      |
| F4        | Backend, auth, sinkronisasi     | 3 minggu      | 6            | G3      |
| F5        | Inventori                       | 1,5 minggu    | 3            | —       |
| F6        | Laporan, audit, pengaturan      | 2 minggu      | 4            | —       |
| F7        | Desktop & mobile                | 2 minggu      | 4            | G4      |
| F8        | Hardening, backup, dokumentasi  | 1,5 minggu    | 3            | G5      |
| F9        | Beta pilot & rilis v1.0         | 1 minggu      | 2            | —       |
| **Total** |                                 | **18 minggu** | **38**       |         |

Catatan: total person-weeks > kapasitas kalender (2 dev × 18 minggu × 0,8 = 28,8) karena beberapa item berjalan paralel dan sebagian dikerjakan bergantian. Angka ini adalah **batas atas realistis**; cut line di §9 menjaga agar tetap muat.

## 4. Detail fase

### F0 — Fondasi (minggu 1)

**Tujuan**: semua orang bisa `pnpm install && pnpm dev` dan melihat aplikasi kosong; CI berjalan.

**Pekerjaan**

- Inisialisasi monorepo pnpm + Turborepo, TypeScript strict, Biome, Changesets.
- Struktur paket sesuai [techstack.md §4](./techstack.md#4-struktur-repository).
- `apps/app` dengan Vite + React + TanStack Router + Tailwind + shadcn/ui; layout dasar & design token.
- `apps/api` Fastify kosong + `/health`; `infra/compose.dev.yaml` (Postgres, MinIO, Mailpit).
- Skema awal Drizzle (client & server) untuk 6 tabel inti; migrasi pertama.
- CI: lint, typecheck, unit test, build web; template issue/PR; LICENSE, README, CONTRIBUTING, CODE_OF_CONDUCT.
- ADR-001…ADR-012 dipindahkan ke `docs/adr/` dan disepakati.
- Setup seed data development.

**Deliverable**: repo publik/private siap, CI hijau, app shell berjalan, compose dev jalan.

**Exit criteria**: developer baru bisa menjalankan proyek < 15 menit mengikuti README; `pnpm test` dan `pnpm build` lulus.

**Risiko**: keputusan lisensi tertunda → batasi ke AGPL sementara, finalisasi sebelum rilis.

---

### F1 — Domain core + database lokal (minggu 2–3)

**Tujuan**: logika uang, pajak, keranjang, dan order terbukti benar tanpa UI.

**Pekerjaan**

- `packages/core`: `money`, `pricing`, `discount allocation`, `tax` (inklusif/eksklusif), `rounding`, `cart`, state machine order/payment/shift.
- `packages/db`: skema lengkap SQLite, migrasi, repository per agregat, event bus perubahan.
- Driver: web (sqlite-wasm + OPFS di Worker, Web Locks) dan Node (`node:sqlite` untuk test/tooling).
- `packages/sync`: model outbox, kontrak command, status, backoff (belum jaringan).
- Test: property test `fast-check` untuk total & alokasi; golden test 50 skenario dari [functionalities.md §2](./functionalities.md#2-aturan-uang--perhitungan).
- Seed: 1 bisnis, 1 outlet, 3 kategori, 20 produk (termasuk varian), 1 kasir. Modifier mengikuti keputusan pilot retail dan digeser ke v1.1.

**Exit criteria**: 100% skenario perhitungan lulus; repository teruji dengan SQLite in-memory; tidak ada akses Drizzle dari `core`.

**Risiko**: cakupan domain melebar (pembelian, transfer) → tunda ke F5/F6; fokus penjualan.

---

### F2 — POS inti / v0.1 dogfood (minggu 4–6)

**Tujuan**: kasir bisa berjualan tunai, menahan order, membuka/menutup shift, dan mencetak struk HTML — sepenuhnya offline.

**Pekerjaan**

- Layar POS: grid produk, kategori, pencarian, scan HID, keranjang, qty, catatan, hapus.
- Varian & modifier; diskon item/order; approval PIN (mock sampai F4).
- Layar pembayaran tunai + kembalian + quick cash; split tender dasar.
- Hold/recall; detail transaksi; void dasar.
- Shift: buka, cash in/out, tutup + hitung kas.
- Struk HTML + dialog print OS; halaman riwayat transaksi.
- Indikator offline + jumlah outbox; halaman sync placeholder.
- E2E Playwright: jual → bayar → reload → data ada.

**Deliverable**: build web yang bisa dipakai di toko percobaan (dogfood) tanpa server.

**Status F2 (web/PWA)**: grid produk, pencarian, kategori, varian, scan barcode HID (Enter), keranjang, diskon item/pesanan, catatan, hold/recall, tunai + split tender manual, struk HTML 80mm, riwayat, void dengan pengembalian stok, shift + kas masuk/keluar, dan halaman antrean sync sudah ada. Modifier ditunda ke v1.1; PIN approval masih mock; refund terpisah dan sync jaringan belum. Cetak struk baru diverifikasi di Chromium (PDF 80mm); Firefox dan printer thermal asli masuk F3.

**Exit criteria (G1)**: 50 transaksi berturut-turut tanpa kehilangan data; reload tidak menghilangkan transaksi; cetak HTML berhasil di Chrome & Firefox; shift menutup dengan kas benar.

**Catatan**: ini titik di mana aplikasi **sudah berguna** meski belum ada backend. Prioritaskan stabilitas.

---

### F3 — Pembayaran, struk thermal, hardware web (minggu 6–8, paralel dengan awal F4)

**Tujuan**: pembayaran realistis dan cetak thermal via browser.

**Pekerjaan**

- `packages/printing`: template 58/80 mm, renderer ESC/POS, logo/dither, charset, salinan.
- Adapter WebUSB & WebSerial (Chrome/Edge); fallback HTML; test print.
- Cash drawer kick via printer; konfigurasi printer per device.
- Scanner kamera (`@zxing/browser`) + HID; input manual.
- QRIS statis: upload gambar merchant, tampilkan, konfirmasi manual + referensi.
- Kartu/EDC/transfer manual; split payment lengkap.
- Refund & void penuh (stok, kas, audit lokal); cetak ulang + watermark.
- Struk digital: PDF (print), WhatsApp deep link.
- Golden test struk (snapshot byte ESC/POS).

**Exit criteria (G2)**: 100 skenario uang lulus; cetak 58 & 80 mm pada perangkat uji; refund mengembalikan stok & kas; total struk = total order di 200 transaksi acak.

**Status F3.1**: `packages/printing` sudah ada — model struk netral, layout 32/48 karakter, format rupiah/qty/tanggal, renderer ESC/POS (CP850, bold, align, potong, cash drawer, salinan), dan golden test byte. Struk HTML di app memakai model yang sama.

**Status F3.2**: halaman `/pengaturan` menyimpan konfigurasi printer per device (SQLite `settings`), transport WebUSB dan Web Serial, test print untuk 58/80 mm, mode HTML fallback, serta tombol buka laci kas. Di Linux, WebUSB memerlukan `sudo modprobe -r usblp` agar Chrome bisa claim interface; printer Caysn `4b43:3538` sudah terverifikasi cetak 58 mm. Perintah potong memakai `GS V 1` karena varian `GS V B 0` membuat sebagian printer clone mencetak huruf "B". 80 mm belum diuji pada perangkat fisik.

**Status F3.3**: refund parsial per item sudah ada — tabel `refunds`/`refund_items`, stok kembali lewat `stock_movements`, kas shift dikurangi untuk refund tunai, outbox `sale.refund`, dan transaksi yang sudah direfund tidak bisa di-void.

**Status F3.4**: QRIS statis bisa diunggah di `/pengaturan` dan tampil di dialog pembayaran; nomor referensi wajib untuk QRIS dan ikut tercetak di struk. Split tender mendukung QRIS, kartu, transfer, dan e-wallet.

**Status F3.5**: scan kamera memakai `@zxing/browser` yang dimuat lazy, dengan fallback input barcode manual; struk digital punya tautan WhatsApp (teks 58 mm) dan tombol Simpan PDF lewat dialog cetak browser.

**Status F3.6**: halaman `/produk` bisa menambah, mengedit, dan menonaktifkan produk lokal. Stok awal dicatat lewat `stock_movements`, barcode bisa manual atau EAN-13 internal otomatis, dan label 38×21 mm bisa dicetak di A4 (5×13) atau diunduh sebagai SVG. Setiap perubahan menulis outbox `catalog.upsert`, `catalog.delete`, atau `stock.adjust`; varian masih read-only.

**Status G2 (software)**: uji otomatis lulus — 192 skenario uang (12 golden + 180 matriks invariant), 200 transaksi acak dengan baris TOTAL struk 58 & 80 mm sama dengan total order, serta refund tunai/non-tunai yang mengembalikan stok dan kas (tutup shift balance setelah refund penuh). Cetak fisik 58 mm tercatat berhasil pada Caysn; 80 mm belum diuji karena perangkat uji hanya 58 mm. G2 software dianggap lulus; verifikasi fisik 80 mm tetap menjadi catatan.

**Risiko**: WebUSB tidak tersedia di Safari/Firefox → dokumentasikan, sediakan HTML print; desktop Tauri menutup celah di F7.

---

### F4 — Backend, auth, sinkronisasi (minggu 8–11)

**Tujuan**: multi-device dengan data konsisten; server self-host.

**Pekerjaan**

- Skema Postgres + migrasi; seed; repository server.
- Better Auth: register/login, sesi, JWT, refresh, device token.
- Pairing device (QR + kode), persetujuan, cabut device.
- API: catalog, sales, inventory, shifts, users, settings (read + write sesuai kebutuhan sync).
- Sync: `POST /sync/push`, `GET /sync/pull`, `GET /sync/bootstrap`, `GET /sync/stream` (SSE), idempotency, `change_log`, conflict 409.
- Validasi ulang total di server; flag `needs_review` tanpa menolak sale.
- Worker pg-boss: retensi change_log, email, rekonsiliasi (kerangka).
- Halaman Sync: antrean, konflik, resync, status device; pairing UI.
- Compose produksi + Caddy + dokumentasi deploy.
- Test integrasi dua client (Vitest + dua SQLite) dan E2E offline→online.

**Exit criteria (G3)**: dua device offline menjual item yang sama → keduanya tersimpan, stok akhir benar, tidak ada duplikasi setelah 10× retry; edit katalog bersamaan menghasilkan konflik yang terlihat; restore bootstrap device baru < 60 detik untuk 10 ribu baris.

**Risiko**: sync adalah komponen paling kompleks → timebox, prioritaskan `sale.create` + `catalog.upsert` + `stock.adjust`; command lain menyusul.

**Status F4.1**: `packages/db-server` menyimpan skema Postgres (mirror SQLite), migrasi Drizzle, seed demo, repository katalog, `change_log`, dan `mutation_log`. API memakai pool `pg`, menjalankan migrasi saat startup (`DB_AUTO_MIGRATE`), menyediakan `/health/ready` dengan status database, dan seed opsional lewat `DB_SEED=true` atau CLI `--seed`.

**Status F4.2**: Better Auth menangani register/login owner (email + password, verifikasi email off) dengan bearer token. Endpoint `/v1/auth/*`, `/v1/onboarding`, dan `/v1/me` tersedia. Pairing device memakai kode 6 digit berlaku 10 menit; device menerima token yang disimpan sebagai hash, lalu bisa membaca `/v1/catalog`. Owner dapat melihat dan mencabut device di `/v1/devices`. Login kasir username + PIN di app dan UI pairing belum diwire; menyusul saat sync client (F4.4).

**Status F4.3**: `POST /v1/sync/push`, `GET /v1/sync/pull`, dan `GET /v1/sync/bootstrap` sudah berjalan dengan device token. Setiap command divalidasi Zod, idempotent lewat `mutation_log`, dan menulis `change_log`. Handler tersedia untuk katalog, stok, shift, sale, void, dan refund; `payment.verify` masih `UNSUPPORTED`. Konflik versi katalog mengembalikan 409 berisi snapshot server, sale dengan total tidak konsisten diterima dengan `needs_review`, dan pull tidak mengembalikan perubahan dari device itu sendiri. Payload outbox lokal sudah dilengkapi dan diuji terhadap skema bersama.

**Status F4.4**: app sudah punya mesin sync client — drain outbox (batch 50, backoff), pull `change_log` dengan cursor per bisnis, dan apply produk/stok/order/refund/shift/cash movement ke SQLite. Sync dipicu setelah mutasi, saat online, foreground, interval 30 detik, dan tombol manual. Halaman `/sinkronisasi` punya pairing lewat kode 6 digit, login/daftar owner + onboarding, aktivasi perangkat, status koneksi, dan daftar konflik. Pairing menjalankan bootstrap lalu mengganti sesi bisnis/outlet/device lewat localStorage + reload. Vite mem-proxy `/v1` ke API.

**Status F4.5**: konflik katalog bisa diselesaikan dengan **Gunakan versi server** atau **Abaikan**; endpoint SSE `/v1/sync/stream` mengirim notifikasi perubahan (in-memory per proses) dan client membuka stream dengan bearer token lalu memicu sync. Compose produksi laptop/LAN, Dockerfile API/web, Caddy (HTTPS internal, COOP/COEP, proxy SSE), dan `docs/deploy.md` sudah ada. PIN kasir lokal, LISTEN/NOTIFY multi-instance, dan E2E dua browser nyata belum; G3 baru diverifikasi lewat test integrasi dua device.

---

### F5 — Inventori (minggu 11–12)

**Tujuan**: stok yang bisa dipercaya dan bisa dikoreksi.

**Pekerjaan**

- Movement otomatis dari sale/refund/void; recompute `stock_levels`.
- Penyesuaian manual (alasan wajib), ambang stok rendah, badge POS.
- Stock opname: input hitung fisik, preview selisih, commit koreksi, ekspor.
- Riwayat movement + filter.
- Laporan stok minus & nilai persediaan (cost).
- (Jika waktu) supplier & pembelian sederhana — jika tidak, geser ke v1.1.

**Exit criteria**: 100 transaksi + 10 refund menghasilkan stok = Σ movement; opname 50 produk < 5 menit; tidak ada update langsung ke `stock_levels` (dicek test).

**Status F5**: halaman `/stok` menyediakan ringkasan nilai persediaan, stok rendah, stok minus, penyesuaian manual dengan alasan wajib, opname massal dengan preview selisih + ekspor CSV, serta riwayat movement. Ambang stok rendah tersimpan per produk (default 5) dan muncul sebagai badge di POS. Koreksi stok menulis `stock_movements` + outbox `stock.adjust`; `stock_levels` hanya diperbarui lewat jalur itu. Supplier/pembelian digeser ke v1.1.

---

### F6 — Laporan, audit, pengaturan (minggu 12–14)

**Tujuan**: owner bisa mengambil keputusan dan mengaudit.

**Pekerjaan**

- Laporan: harian, per produk/kategori, per shift/kasir, metode bayar, pajak/service, laba kotor, diskon/void.
- Filter tanggal/outlet/kasir + ekspor CSV (streaming untuk data besar).
- Dashboard ringkas (hari ini, 7 hari, produk terlaris).
- Audit log viewer (owner/admin) + filter.
- Pengaturan: bisnis, outlet, pajak, pembulatan, struk, metode bayar, QRIS statis, user & role, device.
- Impor produk CSV + laporan hasil.
- Backup/restore client (ekspor/impor) + tombol full resync.

**Exit criteria**: laporan 50 ribu transaksi < 2 detik; CSV terbuka benar di Excel `id-ID`; audit mencatat semua aksi sensitif; role cashier tidak bisa membuka halaman admin (E2E).

**Status F6**: `/laporan` menampilkan ringkasan hari ini, omzet, transaksi, item terjual, laba kotor, diskon, void, refund, breakdown metode bayar, produk terlaris, kategori, shift, dan per kasir; filter tanggal + kasir; ekspor CSV. `/produk` punya impor CSV dan harga bertingkat (bundle 3 = Rp 100.000). `/pengaturan` punya profil toko tersinkron, pajak default + override produk, metode pembayaran aktif, footer struk, pengguna + PIN lokal, ganti kasir, audit log + filter, serta backup/restore JSON. Route admin disembunyikan/diblokir untuk kasir. Test performa laporan 50 ribu order lulus <2 detik.

---

### F7 — Desktop & mobile (minggu 14–16)

**Tujuan**: distribusi native dengan hardware penuh.

**Pekerjaan**

- `apps/desktop` (Tauri 2): SQLite native, secure token (keychain), WebUSB/serial/TCP printer, drawer, auto-update, single instance.
- `apps/mobile` (Capacitor 7): SQLite, BLE printer, kamera, secure storage, Android build (APK/AAB), iOS build opsional (butuh macOS).
- Adaptasi UI: safe area, orientasi, ukuran layar kecil, keyboard.
- Setup onboarding native: izin Bluetooth/kamera, pairing, test print.
- CI release: matrix Tauri (Linux/Windows/macOS), Android APK, artefak bertanda tangan.
- Dokumentasi instalasi per platform + model printer yang diuji.

**Status F7 (jalur klien selesai)**: shell Tauri 2 dan Capacitor 8 memakai satu basis kode dengan driver SQLite native, ikon, safe area, izin kamera, serta printer desktop USB/LAN (`print_usb`, `print_tcp`). Sync native didukung CORS + SSE; pairing owner bisa membuat kode perangkat lain dari halaman sinkronisasi yang sudah terhubung, dan outbox difilter per bisnis. Web build menghasilkan PWA (manifest, service worker, ikon) untuk iPhone owner; APK release bertanda tangan lokal tersedia. Patch bug SQLite Android ada di `patches/`. Petunjuk ada di [platform.md](./platform.md). Ditunda: BLE Android, Tauri auto-update/single instance, secure token keychain/Keystore, iOS native, dan uji fisik printer/USB. Web tetap memakai OPFS dan 22 E2E lulus.

**Exit criteria (G4)**: cetak dari desktop (USB/TCP) dan Android (BLE) pada perangkat uji; scan kamera; app bertahan setelah update; tidak ada regresi E2E web.

---

### F8 — Hardening, backup, dokumentasi (minggu 16–17)

**Status F8 (berjalan)**: rate limit API (register/login/pairing/sync/katalog), audit otorisasi lintas bisnis + test, mutation ID tidak bocor lintas bisnis, kode pairing unik, CSP + header keamanan di preview/Caddy, upgrade Capacitor 8.7.2 (advisory kritis), script backup/restore drill dengan checksum identik, dokumentasi [security.md](./security.md) dan [backup.md](./backup.md). Juga: skrip load test `apps/api/scripts/sync-load.ts` (10 device, 50.000 transaksi; lokal 50.000 push ±300 dtk, pull 50.001 perubahan ±2,3 dtk), test clock skew + batch limit + SSE reconnect, endpoint `/health/metrics` + log push, panduan [deploy-vps.md](./deploy-vps.md)/[troubleshooting.md](./troubleshooting.md), audit [accessibility.md](./accessibility.md), E2E offline sale (menemukan & memperbaiki bug React Query menahan mutation saat offline → `networkMode: 'always'`). Total 23 E2E. Belum: uji storage penuh perangkat nyata, screen reader manual, dan beberapa item observability lanjutan.

**Tujuan**: layak dipakai UMKM nyata.

**Pekerjaan**

- Uji beban sync (10 device, 50 ribu transaksi), uji storage penuh, uji jam skew.
- Security review: otorisasi per outlet, rate limit, CSP, audit secrets, dependency audit.
- Backup/restore server diuji (restore drill), script migrasi + rollback.
- Observability: log, health, metrik sync, dashboard sederhana.
- Panduan: deploy VPS, deploy LAN/mini PC, setup printer, pairing, backup, troubleshooting.
- Audit aksesibilitas & i18n; perbaikan copy.
- Bug bash internal + 20 skenario E2E penuh.

**Exit criteria (G5)**: restore dari backup menghasilkan data identik (checksum); tidak ada bug kritis/tinggi terbuka; deploy dari nol < 30 menit; dokumentasi diverifikasi orang yang belum pernah melihat proyek.

---

### F9 — Beta pilot & rilis v1.0 (minggu 18)

**Status F9 (persiapan selesai, pilot belum)**: versi dinaikkan ke 1.0.0, `CHANGELOG.md`, `SECURITY.md`, `ROADMAP.md`, `docs/release-checklist.md`, draf pengumuman, pilot kit (`docs/pilot.md`, checklist toko, formulir feedback, template CSV), dan deploy Cloudflare Tunnel (`infra/Caddyfile.tunnel`, `infra/compose.tunnel.yaml`, `docs/deploy-cloudflare-tunnel.md`). Belum: pilot UMKM nyata, tag/rillis v1.0, verifikasi manual di perangkat/VPS.

**Tujuan**: validasi di lapangan dan rilis publik.

**Pekerjaan**

- Onboarding 2–3 UMKM (1 retail, 1 F&B), pendampingan 3–5 hari.
- Perbaikan bug pilot; tuning alur & default.
- Rilis v1.0: tag, changelog, binary desktop, APK, image Docker, panduan.
- Pengumuman open source; issue template; roadmap publik.

**Exit criteria**: ≥ 100 transaksi nyata di pilot tanpa kehilangan data; ≥ 1 toko bersedia lanjut; rilis dapat diunduh & di-deploy.

## 5. Ketergantungan & jalur kritis

```mermaid
flowchart LR
  F0 --> F1 --> F2 --> F3
  F1 --> F4
  F2 --> F4
  F4 --> F5 --> F6
  F3 --> F6
  F4 --> F7
  F6 --> F8 --> F9
  F7 --> F8
```

- **Jalur kritis**: F0 → F1 → F2 → F4 (sync) → F7 (native) → F8 → F9.
- F3 (printing) bisa berjalan paralel dengan awal F4 karena kontrak sync belum dibutuhkan untuk renderer.
- F5 dan F6 bergantung pada repository + event, bukan UI POS.
- Jika backend terlambat, F6 tetap bisa dikerjakan (laporan lokal), tetapi F7 menunggu auth.

## 6. Pembagian kerja yang disarankan

| Minggu | Dev A (frontend/POS)             | Dev B (backend/infra)                        |
| ------ | -------------------------------- | -------------------------------------------- |
| 1      | App shell, design token, routing | Monorepo, CI, compose, skema server          |
| 2–3    | POS UI, katalog, shift           | Domain core, SQLite driver, repository, test |
| 4–6    | Cart, payment, receipt HTML, E2E | API skeleton, auth, Postgres schema, pairing |
| 6–8    | ESC/POS, WebUSB/Serial, refund   | Sync push/pull, change_log, idempotency      |
| 8–11   | Sync UI, konflik, settings       | Sync server, SSE, worker, deploy compose     |
| 11–12  | Inventory UI, opname             | Inventory API + recompute, test              |
| 12–14  | Reports, export, audit, settings | Reports API? (lokal), backup, CSV streaming  |
| 14–16  | Tauri/Capacitor UI, BLE          | Native plugins, release CI, signing          |
| 16–17  | Bug bash, a11y, dokumentasi      | Security, load, restore drill                |
| 18     | Pilot & rilis                    | Pilot & rilis                                |

## 7. Strategi pengujian

| Level       | Cakupan                                              | Alat                        | Frekuensi               |
| ----------- | ---------------------------------------------------- | --------------------------- | ----------------------- |
| Unit        | Money, pajak, diskon, rounding, state machine        | Vitest + fast-check         | Setiap commit           |
| Integration | Repository SQLite, transaksi atomik, migrasi         | Vitest                      | Setiap commit           |
| Sync        | Dua client, retry, idempotency, konflik, bootstrap   | Vitest + Postgres container | Setiap PR sync          |
| E2E         | Alur kasir, offline→online, pairing, refund, laporan | Playwright                  | Setiap PR               |
| Hardware    | Cetak USB/BLE/TCP, scanner, drawer                   | Manual matrix               | Setiap rilis            |
| Performance | 10 ribu SKU, 100 ribu transaksi, 10 device           | k6 + script seed            | Sebelum rilis           |
| Restore     | Backup → restore → verifikasi                        | Script                      | Bulanan + sebelum rilis |
| Security    | Otorisasi, rate limit, secret scan, dependency       | Manual + CI                 | Sebelum rilis           |

**Data uji**: generator deterministik (seed tetap) untuk 10 ribu produk & 100 ribu order; screenshot test untuk grid POS dan struk.

## 8. Rencana rilis

| Rilis               | Isi                                                             | Kriteria            |
| ------------------- | --------------------------------------------------------------- | ------------------- |
| `v0.1.0` (akhir F2) | POS offline, tunai, shift, struk HTML                           | Dogfood internal    |
| `v0.5.0` (akhir F7) | Sync, QRIS statis, refund, inventori, laporan, desktop, Android | Beta tertutup       |
| `v1.0.0` (akhir F9) | Semua fitur **M** stabil, dokumentasi, backup                   | Publik              |
| `v1.1.0`            | Fitur **S** pilihan                                             | Setelah umpan balik |

Setiap rilis: tag Git, changelog (Changesets), image Docker `ghcr.io/...:vX.Y.Z`, desktop installer, APK, checksum, catatan migrasi.

## 9. Cut line (jika waktu mepet)

**Tidak boleh dipotong**

- Penjualan offline, tunai, cetak struk, data integrity, backup/restore, refund dasar, shift, sync penjualan.

**Boleh digeser ke v1.1**

- Modifier kompleks, barcode kamera, struk WhatsApp/email, QRIS dinamis, split tender > 2 metode, laporan laba kotor, audit viewer, impor CSV.
- Desktop & Android boleh rilis sebagai "beta" lebih lambat; web/PWA tetap v1.0.

**Boleh dibuang dari v1.0**

- Supplier/pembelian, transfer antar-outlet, laporan diskon/void, multi-shift paralel, 2FA, quick sale.

Urutan pemotongan: fitur **S** → fitur **M** yang tidak dipakai pilot → platform native (tetap PWA).

## 10. Risiko & mitigasi

| Risiko                                        | Prob.  | Dampak | Mitigasi                                                                                  | Pemilik  |
| --------------------------------------------- | ------ | ------ | ----------------------------------------------------------------------------------------- | -------- |
| Sync lebih rumit dari perkiraan               | Tinggi | Tinggi | Timebox, mulai dari `sale.create`; idempotency & property test sejak awal; cut fitur lain | Dev B    |
| Driver SQLite web (OPFS) bermasalah di Safari | Sedang | Tinggi | Deteksi dini di F1; fallback IndexedDB VFS; rekomendasi desktop untuk toko                | Dev A    |
| Fragmentasi printer                           | Tinggi | Sedang | Matrix perangkat, HTML fallback, test print, dokumentasi model                            | Dev A    |
| Scope creep fitur POS                         | Tinggi | Tinggi | MoSCoW + cut line, demo mingguan, backlog terpisah                                        | Keduanya |
| QRIS/PJP onboarding lambat                    | Sedang | Sedang | QRIS statis manual sebagai default; adapter bertahap                                      | Dev B    |
| Regulasi/PII                                  | Rendah | Sedang | Data minimal, audit, dokumentasi retensi, tanpa data kartu                                | Dev B    |
| Kehilangan data lokal (browser eviction)      | Sedang | Tinggi | `persist()`, peringatan, ekspor harian, dorong native                                     | Dev A    |
| Lisensi dependensi                            | Rendah | Sedang | License check CI, pin versi                                                               | Dev B    |
| Kurang pengujian lapangan                     | Sedang | Tinggi | Rekrut pilot sejak F4, uji di toko nyata sebelum v1.0                                     | Keduanya |

## 11. Keputusan yang sudah diambil

| Topik          | Keputusan                                       | Dampak                                               |
| -------------- | ----------------------------------------------- | ---------------------------------------------------- |
| Lisensi        | **AGPL-3.0-or-later**                           | LICENSE + CI license check                           |
| Nama           | **Jualinaja** (`jualinaja.app`, `@jualinaja/*`) | Rename selesai di dokumen dan scaffold               |
| Pajak default  | **0%**, dapat diubah; preset PPN 11% & PB1 10%  | Onboarding menanyakan status PKP                     |
| Vertikal pilot | **Retail kelontong/minimarket**                 | Barcode/stok/opname diprioritaskan; modifier UI v1.1 |
| QRIS           | **Statis manual di MVP**; dinamis v1.1          | Tidak ada dependency PJP untuk rilis v1.0            |
| Standalone     | v2                                              | Fokus server + sync di v1.0                          |

Keputusan yang masih bisa berubah tanpa membongkar arsitektur: PJP pertama (v1.1) dan mode standalone (v2).

## 12. Langkah pertama yang konkret (7 hari)

1. Buat repo + monorepo pnpm/Turborepo + Biome + TypeScript strict.
2. Tulis 6 ADR inti (sync custom, SQLite semua platform, UUIDv7, Postgres+Fastify, QRIS pluggable, lisensi).
3. Scaffold `apps/app` (Vite, React, TanStack Router, Tailwind, shadcn) dengan layout POS kosong.
4. Scaffold `packages/core` + test money/tax/rounding dengan 20 kasus awal.
5. Tulis skema SQLite inti (products, orders, payments, shifts, stock_movements, outbox) + migrasi pertama.
6. Implementasi `SqliteDriver` web (worker OPFS) + test persistensi setelah reload.
7. `infra/compose.dev.yaml` (Postgres, MinIO, Mailpit) + README 15 menit.
8. Setup CI (lint, typecheck, test, build) dan template PR/issue.
9. Seed data 20 produk + 1 outlet; layar POS menampilkan produk dari SQLite.
10. Demo Jumat: tambah produk ke keranjang, reload, keranjang tetap ada (bukti persistensi).

## 13. Indikator proyek sehat

- Setiap minggu ada demo yang bisa dijalankan, bukan slide.
- Waktu dari `git clone` ke aplikasi berjalan < 15 menit.
- Tidak ada bug kritis data loss di staging.
- Outbox pending di lingkungan uji selalu 0 setelah online.
- Waktu review PR < 24 jam; PR < 400 baris perubahan.
- Setiap fitur yang selesai punya test dan dokumentasi singkat.
