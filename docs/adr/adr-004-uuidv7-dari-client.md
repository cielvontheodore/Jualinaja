# ADR-004: UUIDv7 dari client

- Status: Accepted
- Tanggal: 5 Desember 2026

## Konteks

Keputusan ini diambil saat fase perencanaan F0. Ringkasan lengkap ada di [architecture.md](../architecture.md) §13.

## Keputusan

Semua ID dibuat di client sebagai UUIDv7 sebelum data dikirim ke server.

## Alternatif

Auto-increment, ULID.

## Alasan

Pembuatan offline aman, tetap sortable, dan tidak butuh koordinasi server.

## Konsekuensi

Perangkat dengan jam mundur dapat menghasilkan urutan yang tidak ideal; ID tetap unik. Jangan pernah memakai ID untuk otorisasi.
