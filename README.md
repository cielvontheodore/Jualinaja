# Jualinaja

Aplikasi kasir open source untuk UMKM Indonesia. Offline-first, jalan di HP, tablet, laptop, dan PC toko. Jualin aja.

> Status: **F2 selesai; F3 web selesai; F4 selesai; F5 inventori; F6 laporan & pengaturan; F7 native parsial**. POS berjalan offline di SQLite/OPFS: tunai & split tender, diskon, catatan, void, refund parsial, shift, hold/recall, riwayat, sync. F3 menambahkan struk ESC/POS 58/80 mm, printer WebUSB/Serial, QRIS statis, scan kamera, struk digital, kelola produk, dan label barcode. G2 software lulus; cetak fisik 58 mm berhasil, 80 mm belum. F4 menambahkan Postgres, Better Auth, pairing device, sync client/server, konflik, SSE, dan deploy laptop/LAN. F5 menambahkan penyesuaian stok, opname + CSV, riwayat movement, nilai persediaan, dan stok rendah. F6 selesai: laporan per produk/kategori/shift/kasir + ekspor CSV, impor produk CSV, harga bertingkat, pengguna + PIN lokal, audit log + filter, profil toko, pajak, metode bayar, footer struk, backup/restore, dan guard halaman admin. F7 jalur klien selesai: shell Tauri 2 dan Capacitor 8 dengan SQLite native, PWA offline untuk iPhone owner, sinkronisasi native dengan CORS, tombol pairing setelah terhubung, printer USB/LAN desktop, dan APK release bertanda tangan lokal. F8 berjalan: rate limit, audit otorisasi, CSP, upgrade Capacitor 8.7.2, backup/restore drill, load test sync 50 ribu transaksi, dokumentasi VPS/troubleshooting; lihat [security.md](./docs/security.md) dan [platform.md](./docs/platform.md). Lihat [implementation-plan.md](./docs/implementation-plan.md).

## Kenapa

- Kasir tetap jalan saat internet mati: jual, bayar tunai, cetak struk, refund, dan laporan.
- Satu codebase untuk web/PWA, desktop (Tauri), dan Android/iOS (Capacitor).
- Bisa self-host di VPS murah atau mini PC toko. Tanpa langganan, tanpa layanan wajib.
- Dibuat untuk retail kelontong/minimarket: barcode, stok, opname, laporan.

## Stack

React 19 + Vite + TanStack Router · Tailwind CSS 4 · SQLite (OPFS/native) + Drizzle · Fastify 5 + PostgreSQL 17 · custom offline sync.

Detail: [techstack.md](./docs/techstack.md) · [architecture.md](./docs/architecture.md).

## Mulai

Prasyarat: Node 24+, pnpm 10+, Docker (untuk Postgres/MinIO/Mailpit).

```bash
pnpm install
pnpm infra:up
pnpm db:server:migrate   # migrasi Postgres (DATABASE_URL default localhost)
pnpm dev
```

- App: http://localhost:5173
- API: http://localhost:3000/health/live
- Kesiapan API + database: http://localhost:3000/health/ready
- Mailpit: http://localhost:8025

Seed data server (opsional):

```bash
DATABASE_URL=postgres://jualinaja:jualinaja@localhost:5432/jualinaja \
  pnpm --filter @jualinaja/db-server db:migrate --seed
```

Perintah lain:

```bash
pnpm test        # unit test
pnpm e2e         # E2E Playwright (butuh browser Chromium)
pnpm typecheck   # TypeScript
pnpm lint        # Biome
pnpm build       # build web
pnpm infra:down  # matikan infrastruktur
pnpm infra:prod:up   # deploy produksi laptop/LAN (lihat docs/deploy.md)
pnpm infra:prod:down
pnpm infra:tunnel:up   # deploy Cloudflare Tunnel (butuh .env)
pnpm infra:tunnel:down
pnpm infra:tunnel:logs
pnpm backup:drill    # backup + restore drill + checksum (butuh Docker + Python 3)
pnpm audit:prod      # audit dependency produksi
```

## Struktur

```
apps/app       React SPA (POS, katalog, laporan)
apps/api       Fastify API
packages/core  domain murni: uang, pajak, keranjang, order
packages/db    skema SQLite + migrasi + repository + driver Node/web
packages/db-server skema Postgres + migrasi + seed + repository server
packages/sync  kontrak command & outbox sync
packages/shared tipe & skema Zod lintas client/server
docs/          arsitektur, fitur, fungsionalitas, rencana
infra/         Docker Compose untuk pengembangan
```

### Catatan deploy web

SQLite WASM memakai OPFS di Web Worker. Server wajib mengirim header:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

`vite dev` dan `vite preview` sudah mengaturnya. Tanpa header ini database jatuh ke mode in-memory (data hilang saat reload).

## Dokumen

- [techstack.md](./docs/techstack.md)
- [architecture.md](./docs/architecture.md)
- [features.md](./docs/features.md)
- [functionalities.md](./docs/functionalities.md)
- [implementation-plan.md](./docs/implementation-plan.md)
- [deploy.md](./docs/deploy.md)
- [security.md](./docs/security.md) · [backup.md](./docs/backup.md)
- [deploy-vps.md](./docs/deploy-vps.md) · [deploy-cloudflare-tunnel.md](./docs/deploy-cloudflare-tunnel.md)
- [troubleshooting.md](./docs/troubleshooting.md) · [accessibility.md](./docs/accessibility.md)
- [pilot.md](./docs/pilot.md) · [release-checklist.md](./docs/release-checklist.md) · [CHANGELOG.md](./CHANGELOG.md) · [ROADMAP.md](./ROADMAP.md) · [SECURITY.md](./SECURITY.md)
- [ADR](./docs/adr/README.md)
- [Kontribusi](./CONTRIBUTING.md) · [Kode etik](./CODE_OF_CONDUCT.md)

## Keputusan

| Topik         | Keputusan                                   |
| ------------- | ------------------------------------------- |
| Lisensi       | AGPL-3.0-or-later                           |
| Nama          | Jualinaja (`jualinaja.app`, `@jualinaja/*`) |
| Pajak default | 0%, dapat diubah; preset PPN 11% & PB1 10%  |
| Pilot         | Retail kelontong/minimarket                 |
| QRIS          | Statis manual di MVP; dinamis v1.1          |
| Offline       | SQLite lokal, sync command-based            |

## Lisensi

AGPL-3.0-or-later. Lihat [LICENSE](./LICENSE).
