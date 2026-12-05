# Techstack — Jualinaja

> Status: draft v0.1 · 5 Desember 2026
> Dokumen terkait: [architecture.md](./architecture.md) · [features.md](./features.md) · [functionalities.md](./functionalities.md) · [implementation-plan.md](./implementation-plan.md)

## 1. Prinsip pemilihan

1. **Offline-first, bukan online-with-cache.** Kasir harus bisa menerima uang dan mencetak struk saat internet mati total. SQLite lokal adalah sumber kebenaran di device; server adalah titik konsensus untuk sinkronisasi.
2. **Satu codebase, tiga distribusi.** Web/PWA, desktop (Tauri), dan Android/iOS (Capacitor) memakai UI dan domain logic yang sama. Yang berbeda hanya adapter platform (database, printer, storage, secure token).
3. **Self-host murah dan sederhana.** Cukup satu VPS 2 vCPU / 4 GB atau mini PC di toko. Tanpa layanan berbayar wajib, tanpa subscription.
4. **Hardware nyata.** Printer thermal 58/80 mm, barcode scanner, cash drawer, dan QRIS adalah kebutuhan utama, bukan afterthought.
5. **Open source tanpa jebakan lisensi.** Semua dependensi inti berlisensi MIT/Apache-2.0/BSD/ISC. Tidak ada komponen FSL/BSL/premium yang wajib untuk fitur inti.
6. **Kecil tapi serius.** Monorepo modular, bukan microservices. Satu API, satu worker, satu Postgres. Bisa dijalankan satu orang, bisa dikembangkan komunitas.

## 2. Ringkasan stack

| Lapisan               | Pilihan                                                 | Alasan singkat                                                          |
| --------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------- |
| Bahasa                | TypeScript 5.x (strict)                                 | Satu bahasa untuk client, server, domain, dan tooling                   |
| Monorepo              | pnpm 10 + Turborepo 2                                   | Workspace cepat, cache build, batas paket yang jelas                    |
| Client                | React 19 + Vite 7                                       | Ekosistem terbesar, SPA tanpa SSR (POS tidak butuh SEO)                 |
| Routing               | TanStack Router                                         | Type-safe, file-based, cocok untuk SPA besar                            |
| Server state          | TanStack Query 5                                        | Cache, retry, invalidasi di atas repository SQLite                      |
| UI state              | Zustand 5                                               | Ringan, hanya untuk state sesi/keranjang/UI                             |
| Styling               | Tailwind CSS 4 + shadcn/ui (Radix)                      | Cepat, aksesibel, mudah dikustom komunitas                              |
| Form & validasi       | React Hook Form 7 + Zod 4                               | Skema Zod dipakai ulang di client, API, dan sync                        |
| Tabel                 | TanStack Table 8                                        | Headless, cocok untuk laporan dan master data                           |
| Grafik                | Recharts 3                                              | Ringan, cukup untuk laporan penjualan                                   |
| i18n                  | i18next + react-i18next                                 | Default `id-ID`, siap `en`                                              |
| PWA                   | vite-plugin-pwa (Workbox)                               | App shell offline, prompt update, installable                           |
| Database lokal        | SQLite (WA-SQLite + OPFS / plugin SQLite native)        | SQL nyata, join, agregasi laporan, satu skema di semua platform         |
| Query builder         | Drizzle ORM + driver `sqlite-proxy`                     | Type-safe, migrasi SQL, adapter seragam untuk wasm/native               |
| Sinkronisasi          | Custom command-based sync (paket `@jualinaja/sync`)     | Penuh kontrol, cocok untuk data append-only, tanpa lisensi pihak ketiga |
| Desktop               | Tauri 2                                                 | Binary kecil, akses USB/serial/TCP, auto-update                         |
| Mobile                | Capacitor 7                                             | WebView + plugin native (BLE printer, kamera, secure storage)           |
| Backend               | Node 24 LTS + Fastify 5                                 | Cepat, sederhana, plugin matang, TypeScript mulus                       |
| API contract          | Zod + `fastify-type-provider-zod` + OpenAPI             | Validasi runtime, tipe end-to-end, dokumentasi otomatis                 |
| Database server       | PostgreSQL 17+                                          | Transaksi kuat, JSONB, seq/change log, ekosistem backup                 |
| ORM server            | Drizzle ORM (Postgres)                                  | Skema konsisten dengan client                                           |
| Auth                  | Better Auth 1.x + JWT (EdDSA)                           | Email/password, sesi, device token, self-host, tanpa vendor             |
| Job queue             | pg-boss 10                                              | Tanpa Redis, cukup Postgres                                             |
| Object storage        | S3-compatible (MinIO self-host / S3 cloud)              | Gambar produk, logo, lampiran; presigned URL                            |
| Email                 | SMTP (Nodemailer) + adapter Resend opsional             | Self-host tanpa biaya                                                   |
| WhatsApp              | Deep link `wa.me` + adapter gateway opsional            | Gratis untuk MVP, bisa ditingkatkan                                     |
| Payment               | Adapter Midtrans/Xendit/DOKU/Mayar + QRIS statis manual | Tidak mengunci ke satu PJP; UMKM tanpa merchant account tetap jalan     |
| Realtime              | SSE (`/v1/sync/stream`) + polling fallback              | Cukup untuk sinyal "ada perubahan", tanpa WebSocket server              |
| Reverse proxy         | Caddy 2                                                 | TLS otomatis, konfigurasi minimal                                       |
| Container             | Docker Compose                                          | Satu perintah deploy, mudah diaudit                                     |
| Unit/integration test | Vitest + fast-check                                     | Cepat; property test untuk uang, pajak, dan sync                        |
| E2E                   | Playwright                                              | Skenario kasir, offline, dua device                                     |
| Lint/format           | Biome 2                                                 | Satu tool, cepat, konfigurasi minim                                     |
| Release               | Changesets + GitHub Actions                             | Versioning paket, build matrix, GHCR                                    |
| Observability         | Pino + health endpoint + GlitchTip/Sentry opsional      | Log terstruktur, crash report opt-in                                    |

Versi di atas adalah **major/minimum**; versi pasti dikunci di `pnpm-lock.yaml` saat inisialisasi. Upgrade mengikuti jadwal bulanan, bukan otomatis.

## 3. Detail per lapisan

### 3.1 Client application

- **Satu app, banyak shell.** `apps/app` adalah SPA Vite. `apps/desktop` (Tauri) dan `apps/mobile` (Capacitor) memuat build yang sama. Tidak ada fork UI.
- **Routing**: TanStack Router dengan route tree file-based. Layout: `auth`, `pos`, `catalog`, `inventory`, `reports`, `settings`, `sync`.
- **State**: keranjang dan sesi di Zustand (ephemeral, per device). Data bisnis dibaca dari SQLite melalui repository; TanStack Query membungkus query repository dengan key `[entity, params]` dan diinvalidasi lewat event bus lokal setelah mutasi. Tidak ada cache server terpisah yang bisa divergen.
- **Offline UX**: banner status koneksi, badge jumlah mutasi tertunda, halaman `Sync Issues` untuk konflik/gagal. Semua aksi kritis (bayar, cetak, refund) tidak pernah diblokir oleh status jaringan.
- **PWA**: precache app shell + aset; data ada di OPFS. `navigator.storage.persist()` diminta saat onboarding. Update memakai prompt "versi baru tersedia" agar kasir tidak ter-reload di tengah transaksi.
- **Aksesibilitas & kecepatan**: target sentuh ≥ 44 px, navigasi keyboard penuh (F2 cari, F4 bayar, F8 tahan), audit kontras WCAG AA.

### 3.2 Lapisan data lokal

- **SQLite di semua platform** agar laporan (join, `GROUP BY`, `SUM`) tidak perlu logika ulang dan skema hanya satu.
- Driver seragam `SqliteDriver`:
  - Web: `@sqlite.org/sqlite-wasm` + OPFS SyncAccessHandle, dijalankan di Web Worker, dipanggil via Comlink agar UI tidak blokir.
  - Node/test: `node:sqlite` (`DatabaseSync`) tanpa dependensi native.
  - Desktop: `tauri-plugin-sql` (SQLite) atau command Rust `rusqlite`.
  - Mobile: `@capacitor-community/sqlite`.
- Drizzle memakai driver `sqlite-proxy`, sehingga satu definisi skema + query builder dipakai di tiga driver.
- Migrasi: SQL yang di-generate `drizzle-kit`, disimpan di `packages/db/migrations`, dijalankan idempoten saat startup dengan tabel `_migrations` dan backup otomatis sebelum migrasi.
- **Batas ukuran**: target nyaman ≤ 200 ribu baris transaksi per device (± 3–5 tahun UMKM). Di atas itu, arsip transaksi lama ke file terpisah (fitur ekspor) dan pertahankan agregat laporan.

### 3.3 Domain core (`packages/core`)

Murni TypeScript, tanpa React/DOM/DB:

- `money`: integer minor unit (IDR = rupiah bulat), operasi aman, pembulatan half-up.
- `pricing`: harga baris, diskon item/order, alokasi diskon, pajak inklusif/eksklusif, service charge, pembulatan total.
- `cart`: aturan tambah/hapus/qty, modifier, varian, batas diskon.
- `order`: state machine, aturan void/refund.
- `permissions`: matriks role → aksi.
- `receipt`: model data struk (bukan renderer).
- `validation`: skema Zod yang dipakai bersama client dan server.

Semua uang disimpan sebagai **integer rupiah** (`BIGINT`), bukan float. Kuantitas `numeric(12,3)` untuk mendukung kg/liter.

### 3.4 Sinkronisasi (`packages/sync`)

- **Command-based**, bukan row replication. Perubahan dikirim sebagai perintah bisnis tervalidasi: `sale.create`, `refund.create`, `product.upsert`, `stock.adjust`, `shift.close`, dst. Server memvalidasi, menulis, lalu mencatat `change_log`.
- **Outbox lokal** dengan `mutation_id` (UUIDv7) sebagai idempotency key. Retry exponential backoff, tidak ada kehilangan transaksi.
- **Pull** berbasis `change_log.seq` (bigserial per business) dengan pagination, bukan timestamp. Jam device tidak pernah dipercaya untuk ordering.
- **Optimistic concurrency** untuk entitas mutable (produk, pelanggan, settings): client mengirim `base_version`; mismatch → `409` + snapshot terbaru.
- **Append-only** untuk transaksi (order, payment, refund, stock movement, shift, cash movement) sehingga tidak ada merge rumit.
- Detail protokol ada di [architecture.md §6](./architecture.md#6-sinkronisasi-offline-first).

### 3.5 Backend (`apps/api`, `apps/worker`)

- Fastify modular: `auth`, `business`, `catalog`, `sales`, `inventory`, `sync`, `payments`, `reports`, `admin`.
- Validasi request & response dengan Zod; OpenAPI di `/docs` (hanya aktif di non-produksi atau dengan auth admin).
- Otorisasi di layer service (bukan hanya route): cek membership, role, dan `outlet_id` pada setiap query.
- Semua query tenant menyertakan `business_id`; `business_id` tidak pernah diambil dari body, selalu dari sesi.
- Worker pg-boss: polling status QRIS, kirim email, webhook retry, kompresi/backup, rekonsiliasi pembayaran, pembersihan `change_log` lama.
- Health: `/health/live`, `/health/ready` (DB + storage).

### 3.6 Pembayaran

Interface `PaymentProvider`:

```ts
interface PaymentProvider {
  createCharge(input: ChargeInput): Promise<ChargeResult>
  getStatus(providerRef: string): Promise<PaymentStatus>
  refund(input: RefundInput): Promise<RefundResult>
  verifyWebhook(headers: Headers, rawBody: string): WebhookEvent
}
```

Adapter: `cash`, `manual` (QRIS statis/transfer/EDC), `midtrans`, `xendit`, `doku`, `mayar`. Provider dipilih per outlet di settings; tanpa provider eksternal aplikasi tetap bisa berjualan.

### 3.7 Cetak & hardware

Paket `@jualinaja/printing`:

- Template struk (58/80 mm, logo, footer, QR struk digital) → model → dua renderer: **ESC/POS bytes** dan **HTML print**.
- Adapter printer: WebUSB, WebSerial, Web Bluetooth, Tauri (USB/serial/TCP 9100), Capacitor BLE, network ESC/POS via Tauri/API bridge.
- Cash drawer: kick command (`ESC p`) lewat printer; fallback USB relay (desktop).
- Scanner: HID keyboard wedge (semua platform) + kamera via `@zxing/browser`/`zxing-wasm`.
- **Fallback universal**: cetak HTML struk lewat dialog print OS. Bekerja di semua browser, tapi tanpa kick drawer dan tanpa ESC/POS mentah.

### 3.8 Keamanan

- Password: Argon2id (Better Auth). PIN kasir: 6 digit, hash terpisah, rate limit + lockout.
- Token: access JWT EdDSA (umur pendek saat online, sliding), refresh token terikat device, disimpan di OS keychain (Tauri/Capacitor) atau IndexedDB (web — risiko didokumentasikan).
- Device pairing: QR + kode 6 digit sekali pakai, kedaluwarsa 5 menit, harus disetujui owner/admin.
- Setiap device bisa dicabut; token device yang dicabut ditolak saat sync.
- Audit log append-only untuk aksi sensitif (void, refund, diskon manual, ubah harga, buka/tutup shift, kelola user).
- Local DB belum terenkripsi di MVP (web OPFS tidak mendukung SQLCipher); mitigasi: PIN lock, enkripsi disk OS, dan opsi SQLCipher untuk Tauri/Capacitor di v1.1. Risiko dicatat di architecture.
- Transport wajib HTTPS; CSP ketat; cookie `HttpOnly` hanya untuk flow web admin, bearer token untuk app.

## 4. Struktur repository

```
jualinaja/
├─ apps/
│  ├─ app/                 # React SPA (Vite) — inti UI
│  ├─ desktop/             # Tauri 2 shell + command native
│  ├─ mobile/              # Capacitor 7 shell + config plugin
│  ├─ api/                 # Fastify 5 + Drizzle (Postgres)
│  └─ worker/              # pg-boss jobs
├─ packages/
│  ├─ core/                # domain murni (uang, pajak, cart, order, permission)
│  ├─ db/                  # skema SQLite, migrasi, repository, driver
│  ├─ sync/                # outbox, push/pull, konflik
│  ├─ ui/                  # design system (shadcn/ui + token)
│  ├─ printing/            # template struk, ESC/POS, HTML
│  ├─ devices/             # adapter printer/scanner/drawer per platform
│  ├─ auth-client/         # sesi, token, pairing
│  ├─ shared/              # tipe & skema Zod lintas client/server
│  ├─ config/              # tsconfig, biome, tailwind preset
│  └─ test-utils/          # factory, fake clock, sqlite in-memory
├─ docs/                   # dokumen ini + ADR + panduan deploy
├─ infra/
│  ├─ compose.yaml         # api, worker, postgres, minio, caddy
│  ├─ caddy/
│  └─ scripts/             # backup, restore, migrate
└─ .github/workflows/      # ci, release-desktop, release-android, docker
```

Aturan batas paket:

- `core` tidak boleh mengimpor React, DB, atau platform API.
- `app` tidak boleh mengimpor Drizzle langsung; hanya lewat `db`/repository.
- `api` tidak boleh mengimpor kode client.
- `shared` hanya berisi tipe/Zod/konstanta, tanpa efek samping.

## 5. Matriks kemampuan platform

| Kemampuan              | Web/PWA                    | Tauri Desktop | Capacitor Mobile   |
| ---------------------- | -------------------------- | ------------- | ------------------ |
| Kasir offline          | ✅ (OPFS)                  | ✅            | ✅                 |
| Cetak ESC/POS USB      | ✅ Chrome/Edge (WebUSB)    | ✅            | ❌ (umumnya)       |
| Cetak ESC/POS Serial   | ✅ Chrome/Edge (WebSerial) | ✅            | ❌                 |
| Cetak Bluetooth        | ⚠️ Android Chrome          | ⚠️            | ✅ (BLE plugin)    |
| Cetak network TCP 9100 | ❌                         | ✅            | ❌                 |
| Cetak HTML (driver OS) | ✅                         | ✅            | ✅ (Android print) |
| Cash drawer kick       | ✅ via printer             | ✅            | ✅ via printer     |
| Barcode HID            | ✅                         | ✅            | ✅                 |
| Barcode kamera         | ✅                         | ✅            | ✅                 |
| Secure token storage   | ⚠️ IndexedDB               | ✅ keychain   | ✅ keychain        |
| Auto-update            | ✅ service worker          | ✅ updater    | ⚠️ store / APK     |
| Multi-device sync      | ✅                         | ✅            | ✅                 |

Implikasi: PWA adalah mode "coba & pakai ringan", desktop adalah mode kasir utama untuk toko dengan printer USB, mobile untuk keliling/checkout cepat dan printer Bluetooth.

## 6. Yang sengaja tidak dipakai

| Kandidat                | Alasan tidak dipilih                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------- |
| Next.js / SSR           | POS adalah SPA terautentikasi; SSR menambah kompleksitas deploy tanpa manfaat          |
| Electron                | Binary 100+ MB, konsumsi RAM tinggi; Tauri lebih ringan                                |
| Redux Toolkit           | Overkill; Zustand + TanStack Query cukup                                               |
| Prisma                  | Engine native menyulitkan target wasm/mobile; Drizzle lebih ringan dan SQL-first       |
| Supabase                | Nyaman di cloud, tapi self-host berat (banyak container) dan mengikat ke ekosistemnya  |
| Firebase                | Vendor lock-in, query offline terbatas, biaya tidak terduga                            |
| PowerSync / ElectricSQL | Kuat, tapi menambah service + lisensi/pola yang tidak perlu untuk data POS append-only |
| MySQL                   | Postgres lebih baik untuk JSONB, sequence, dan constraint                              |
| GraphQL                 | Tidak ada kebutuhan agregasi multi-client; REST + Zod lebih sederhana                  |
| Microservices           | Satu toko, satu tim kecil; monolith modular lebih murah dirawat                        |
| Redis                   | pg-boss cukup; satu komponen lebih sedikit                                             |
| SQLCipher di web        | Tidak didukung OPFS; ditunda ke native                                                 |

## 7. Lisensi & kepatuhan

- Lisensi proyek: **AGPL-3.0-or-later** (final). UMKM bebas memakai/memodifikasi/self-host, tetapi penyedia SaaS yang memodifikasi wajib membuka perubahan.
- Dependensi: hanya MIT, Apache-2.0, BSD, ISC, MPL-2.0. CI menjalankan `license-checker` dan memblokir FSL/BSL/komersial.
- Aset (font, ikon, logo contoh): hanya yang berlisensi jelas; Lucide (ISC), font sistem atau Inter (OFL).
- Kontribusi: DCO atau CLA ringan; semua kontributor setuju lisensi proyek.

## 8. Tooling & CI

- `pnpm` workspace + Turborepo; script standar: `dev`, `build`, `test`, `lint`, `typecheck`, `db:generate`, `db:migrate`.
- Biome untuk lint+format; `tsc --noEmit` untuk typecheck.
- CI (GitHub Actions):
  1. lint + typecheck + unit test (Vitest)
  2. E2E web (Playwright) dengan Postgres + API di service container
  3. build web, Tauri (Linux/Windows/macOS), Android (APK/AAB)
  4. Docker image API/worker → GHCR
  5. license check + dependency audit
- Rilis: Changesets, tag `vX.Y.Z`, catatan rilis otomatis, artefak ditandatangani (Windows codesign opsional, Android keystore).
- Preview deploy: satu environment staging di VPS yang sama (compose terpisah).

## 9. Environment pengembangan

`infra/compose.dev.yaml`: Postgres 17, MinIO, Mailpit, dan opsional API. App berjalan di Vite dengan proxy ke API. Seed data: 1 bisnis, 1 outlet, 20 produk, 2 user (owner, kasir), 1 device.

Variabel lingkungan utama (contoh di `.env.example`):
`DATABASE_URL`, `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `SMTP_URL`, `APP_URL`, `PAYMENT_*`, `SENTRY_DSN` (opsional).

## 10. Anggaran performa

| Operasi                         | Target                                  |
| ------------------------------- | --------------------------------------- |
| Tambah ke keranjang             | < 50 ms (tanpa jaringan)                |
| Cari produk (10 ribu SKU)       | < 100 ms                                |
| Simpan transaksi lokal          | < 150 ms                                |
| Render & kirim ke printer       | < 2 detik                               |
| Buka aplikasi dari cache        | < 2 detik (desktop), < 3 detik (mobile) |
| Sinkron 100 mutasi              | < 5 detik di jaringan normal            |
| Laporan harian (100 ribu baris) | < 1 detik (dengan indeks)               |
| Ukuran bundle awal              | < 350 KB gzip (tanpa chart/laporan)     |
