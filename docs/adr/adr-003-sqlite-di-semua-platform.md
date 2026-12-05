# ADR-003: SQLite di semua platform

- Status: Accepted
- Tanggal: 5 Desember 2026

## Konteks

Keputusan ini diambil saat fase perencanaan F0. Ringkasan lengkap ada di [architecture.md](../architecture.md) §13.

## Keputusan

Web memakai SQLite di OPFS, desktop dan mobile memakai SQLite native. Skema dan query sama di semua target.

## Alternatif

IndexedDB/Dexie, PouchDB.

## Alasan

SQL untuk laporan, skema portabel, dan transaksi ACID.

## Konsekuensi

Perlu adapter penyimpanan per platform dan penanganan kuota OPFS. Migrasi harus jalan di semua target.
