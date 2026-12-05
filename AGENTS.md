# AGENTS.md — Jualinaja

Panduan untuk agent dan kontributor. Baca ini sebelum mengubah kode.

## Status

F0 (fondasi) selesai: monorepo, app shell POS, domain uang/pajak, skema SQLite + migrasi, API health, CI, Compose dev, ADR, dan dokumen komunitas. Belum ada sync, backend penuh, printer, atau seed data.

## Perintah

```bash
pnpm install
pnpm infra:up          # Postgres, MinIO, Mailpit
pnpm dev               # app + api
pnpm dev:app           # hanya web
pnpm test
pnpm typecheck
pnpm lint
pnpm build
pnpm db:generate       # generate migrasi dari packages/db/src/schema.ts
```

## Batas paket

- `packages/core` tidak boleh mengimpor React, Drizzle, DOM, atau API platform.
- `apps/app` tidak boleh mengimpor Drizzle langsung; lewat repository di `packages/db`.
- `apps/api` tidak boleh mengimpor kode client.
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
