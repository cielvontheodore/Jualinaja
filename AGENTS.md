# AGENTS.md — Jualinaja

Panduan untuk agent dan kontributor. Baca ini sebelum mengubah kode.

## Status

F1 (domain core + database lokal) selesai: `packages/core` mencakup uang, pajak, keranjang, state machine order, split tender, shift, UUIDv7, dan nomor order. `packages/db` punya skema SQLite, migrasi, driver Node (`node:sqlite`) dan web (sqlite-wasm + OPFS + Web Locks), repository katalog/order/shift, event bus, dan seed 20 produk. `packages/sync` punya kontrak command dan outbox dengan backoff.

F2 (POS inti) berjalan: POS membaca katalog lokal, memilih varian, menerima scan barcode HID, membuka/menutup shift, mencatat kas masuk/keluar, menerima tunai dan split tender manual (QRIS/kartu/transfer/e-wallet), memberi diskon item/pesanan dan catatan, memvoid transaksi beserta pengembalian stok, menahan/melanjutkan pesanan, mencetak struk HTML 80mm, menampilkan riwayat, dan memperlihatkan antrean outbox. F3 web selesai: renderer ESC/POS 58/80 mm, transport WebUSB/Web Serial, test print, pengaturan printer per device, refund parsial per item, QRIS statis, scan kamera, struk digital WhatsApp/PDF, serta halaman `/produk` untuk tambah/edit/nonaktifkan produk dan cetak label barcode. Varian masih read-only. G2 software lulus: 192 skenario uang, 200 transaksi acak, refund stok/kas; cetak fisik 58 mm berhasil pada Caysn, 80 mm belum diuji. F4 mulai: `packages/db-server` (skema Postgres, migrasi, seed, repository katalog, `change_log`) dan API readiness database. F4.2 menambahkan Better Auth email/password, onboarding owner, pairing device dengan token hash, revoke device, dan katalog API terproteksi. F4.3 menambahkan sync push/pull/bootstrap, idempotency `mutation_log`, `change_log`, handler katalog/stok/shift/sale/void/refund, `needs_review`, dan payload outbox yang tervalidasi. F4.4 menambahkan mesin sync client, apply `change_log` ke SQLite, cursor per bisnis, pairing/login owner di `/sinkronisasi`, bootstrap saat pairing, sesi bisnis dinamis, dan daftar konflik. F4.5 menambahkan resolusi konflik katalog, SSE `/v1/sync/stream`, compose produksi laptop/LAN + Caddy + `docs/deploy.md`. F5 menambahkan halaman `/stok` (penyesuaian, opname + CSV, riwayat movement, nilai persediaan, stok rendah/minus), ambang stok per produk, dan badge stok rendah di POS. F6 selesai: menambahkan `/laporan` (omzet, laba kotor, metode bayar, produk terlaris, kasir, void/refund, filter tanggal, ekspor CSV), impor produk CSV dengan preview, harga bertingkat (bundle: 3 = Rp 100.000) di katalog/keranjang/struk + sync, manajemen pengguna + PIN lokal (PBKDF2), ganti kasir, audit log + filter aksi, profil toko tersinkron (`outlet.update`), pajak default inklusif/eksklusif + override per produk, metode pembayaran aktif, footer struk, dan backup/restore JSON. Ringkasan “Hari ini” ada di atas laporan. F7 jalur klien selesai: shell Tauri 2 + Capacitor 8, driver SQLite native, safe area, ikon, izin kamera, printer USB/LAN desktop (`print_usb`, `print_tcp`), PWA offline (manifest + service worker) untuk iPhone owner, tombol pairing setelah terhubung, filter outbox per bisnis, CORS + SSE sync native, dan APK release bertanda tangan lokal. Patch bug SQLite Android ada di `patches/`. Ditunda: BLE Android, auto-update/single instance Tauri, keychain/Keystore, iOS native. Lihat `docs/platform.md`. F8 berjalan: rate limit API, audit otorisasi lintas bisnis, CSP + header keamanan, Capacitor 8.7.2, backup/restore drill (`scripts/backup-restore-drill.sh`), load test sync (`apps/api/scripts/sync-load.ts`), `/health/metrics`, dokumentasi security/backup/VPS/troubleshooting/accessibility, dan fix React Query `networkMode: 'always'` agar mutation lokal jalan offline. F9 persiapan selesai: versi 1.0.0, CHANGELOG/ROADMAP/SECURITY, release checklist, pilot kit, draf pengumuman, dan deploy Cloudflare Tunnel (`infra/compose.tunnel.yaml`). Pilot UMKM & tag rilis v1.0 belum. Modifier ditunda ke v1.1.

## Perintah

```bash
pnpm install
pnpm infra:up          # Postgres, MinIO, Mailpit
pnpm infra:down        # hentikan infrastruktur dev
pnpm infra:prod:up     # deploy laptop/LAN, lihat docs/deploy.md
pnpm dev               # app + api
pnpm dev:app           # hanya web
pnpm test
pnpm e2e               # Playwright; browser Chromium harus terpasang
pnpm typecheck
pnpm lint
pnpm build
pnpm db:generate       # generate migrasi dari packages/db/src/schema.ts
pnpm db:server:generate # generate migrasi Postgres dari packages/db-server/src/schema.ts
pnpm db:server:migrate  # jalankan migrasi Postgres (butuh DATABASE_URL)
```

## Batas paket

- `packages/core` tidak boleh mengimpor React, Drizzle, DOM, atau API platform.
- `apps/app` tidak boleh mengimpor Drizzle langsung; lewat repository di `packages/db`.
- `apps/api` tidak boleh mengimpor kode client.
- `packages/db-server` hanya untuk server/API; `apps/app` tidak boleh mengimpornya.
- `packages/shared` hanya tipe, skema Zod, dan konstanta tanpa efek samping.

## Aturan domain

- Uang selalu integer rupiah. Tidak ada `float` di jalur uang.
- Persentase dalam basis point (`1100` = 11%).
- Pembulatan half-up; alokasi diskon memakai largest remainder agar jumlahnya persis.
- Urutan hitung ada di `docs/functionalities.md` §2.2. Jangan mengubah urutan tanpa memperbarui test dan dokumen.
- Transaksi append-only. Stok selalu lewat `stock_movements`, bukan update langsung.
- ID memakai UUIDv7 dari client.
- Sale tunai yang sudah selesai tidak boleh ditolak server karena stok negatif.

## Konvensi kode

- TypeScript strict, `verbatimModuleSyntax`, tanpa `any` yang tidak perlu.
- Format & lint: Biome. Jalankan `pnpm lint` sebelum selesai.
- Nama file: kebab-case. Komponen React: PascalCase.
- Teks UI dalam bahasa Indonesia, disiapkan untuk i18n.
- Tailwind: ikuti grid 4px, satu aksen, tanpa gradient/emoji di UI.
- Jangan menambah dependensi tanpa alasan; cek lisensi (MIT/Apache/BSD/ISC).

## Keputusan arsitektur

Lihat `docs/architecture.md` §13. Yang paling penting:

1. Offline-first; SQLite lokal adalah sumber kebenaran saat transaksi.
2. Custom command-based sync (`sale.create`, `catalog.upsert`, dst.), bukan row replication.
3. `change_log.seq` untuk urutan pull, bukan timestamp.
4. Optimistic concurrency (`base_version`) untuk master data.
5. QRIS statis manual di MVP; adapter PJP untuk v1.1.

## Jangan

- Jangan commit secret, file `.env`, database lokal, atau build output.
- Jangan mengubah docs keputusan (nama, lisensi, pajak default, pilot) tanpa konfirmasi.
- Jangan mengklaim fitur yang belum ada di README.
