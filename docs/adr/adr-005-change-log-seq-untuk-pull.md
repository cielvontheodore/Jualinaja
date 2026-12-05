# ADR-005: `change_log.seq` untuk pull

- Status: Accepted
- Tanggal: 5 Desember 2026

## Konteks

Keputusan ini diambil saat fase perencanaan F0. Ringkasan lengkap ada di [architecture.md](../architecture.md) §13.

## Keputusan

Pull memakai cursor `change_log.seq` yang monoton per bisnis, bukan timestamp atau logical clock.

## Alternatif

Timestamp, logical clock.

## Alasan

Tidak bergantung pada jam perangkat dan pagination tetap stabil.

## Konsekuensi

Server harus mengalokasikan `seq` secara atomik. Client menyimpan cursor terakhir dan menangani gap.
