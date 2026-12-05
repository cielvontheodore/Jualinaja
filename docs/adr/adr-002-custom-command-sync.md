# ADR-002: Custom command-based sync

- Status: Accepted
- Tanggal: 5 Desember 2026

## Konteks

Keputusan ini diambil saat fase perencanaan F0. Ringkasan lengkap ada di [architecture.md](../architecture.md) §13.

## Keputusan

Sinkronisasi memakai perintah domain (misalnya `sale.create`, `catalog.upsert`), bukan replikasi baris. Client menulis ke outbox; server memproses idempoten dan menulis `change_log`.

## Alternatif

PowerSync, ElectricSQL, Replicache/Zero, RxDB.

## Alasan

Kontrol penuh, cocok untuk transaksi append-only, tanpa layanan atau lisensi tambahan.

## Konsekuensi

Outbox, retry, idempotency, dan resolusi konflik harus dibangun dan diuji sendiri. Setiap perintah butuh skema validasi dan versi.
