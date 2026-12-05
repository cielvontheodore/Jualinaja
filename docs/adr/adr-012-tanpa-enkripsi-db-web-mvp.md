# ADR-012: Tanpa enkripsi database web di MVP

- Status: Accepted
- Tanggal: 5 Desember 2026

## Konteks

Keputusan ini diambil saat fase perencanaan F0. Ringkasan lengkap ada di [architecture.md](../architecture.md) §13.

## Keputusan

Database SQLite di web tidak dienkripsi pada MVP. Perlindungan mengandalkan PIN aplikasi, sandbox browser, dan kunci OS pada desktop/mobile.

## Alternatif

SQLCipher di semua platform.

## Alasan

OPFS belum mendukung SQLCipher dengan baik; menunda enkripsi lebih aman daripada memberi rasa aman palsu.

## Konsekuensi

Risiko dibahas di dokumentasi keamanan. Desktop/mobile dapat menambahkan SQLCipher lebih dulu. Enkripsi web ditinjau ulang saat OPFS mendukung.
