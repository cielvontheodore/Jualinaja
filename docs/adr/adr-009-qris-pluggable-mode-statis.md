# ADR-009: QRIS pluggable + mode statis manual

- Status: Accepted
- Tanggal: 5 Desember 2026

## Konteks

Keputusan ini diambil saat fase perencanaan F0. Ringkasan lengkap ada di [architecture.md](../architecture.md) §13.

## Keputusan

MVP memakai QRIS statis per outlet dengan konfirmasi manual dan status `unverified`. Antarmuka adapter PJP disiapkan untuk QRIS dinamis di v1.1.

## Alternatif

Hanya satu PJP sejak awal.

## Alasan

UMKM tanpa merchant account tetap bisa menerima QRIS dan rilis tidak bergantung pada onboarding PJP.

## Konsekuensi

Perlu rekonsiliasi manual dengan mutasi bank. Nominal dan referensi wajib dikonfirmasi kasir. Tidak ada auto-confirm di MVP.
