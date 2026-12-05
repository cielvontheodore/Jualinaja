# ADR-001: Satu React SPA + Tauri/Capacitor

- Status: Accepted
- Tanggal: 5 Desember 2026

## Konteks

Keputusan ini diambil saat fase perencanaan F0. Ringkasan lengkap ada di [architecture.md](../architecture.md) §13.

## Keputusan

Memakai satu basis UI React untuk web/PWA, desktop Tauri 2, dan mobile Capacitor 7. Kode platform-spesifik diisolasi di adapter (penyimpanan, printer, scanner).

## Alternatif

Flutter, React Native + Electron.

## Alasan

Satu UI, biaya perawatan rendah, dan PWA bisa dipakai tanpa instalasi.

## Konsekuensi

Build dan uji tiga target di CI. Fitur native harus punya fallback web. Ukuran bundel web perlu dijaga.
