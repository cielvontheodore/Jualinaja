# ADR-010: Konfigurasi printer per device

- Status: Accepted
- Tanggal: 5 Desember 2026

## Konteks

Keputusan ini diambil saat fase perencanaan F0. Ringkasan lengkap ada di [architecture.md](../architecture.md) §13.

## Keputusan

Printer, lebar kertas, dan template struk disimpan per device, bukan per bisnis. Pengaturan disinkronkan sebagai bagian dari profil device.

## Alternatif

Konfigurasi per bisnis.

## Alasan

Printer berbeda di tiap kasir dan pairing device sudah ada.

## Konsekuensi

Kasir baru perlu menyiapkan printer sendiri. Dukungan printer bergantung pada adapter platform (WebUSB/Bluetooth/native).
