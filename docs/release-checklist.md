# Checklist rilis v1.0

## Sebelum rilis

- [ ] Semua test lulus: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm e2e`.
- [ ] CI hijau di `main`.
- [ ] Versi 1.0.0 di semua `package.json`, `/v1/meta`, dan APK
      (`versionName`/`versionCode`).
- [ ] `CHANGELOG.md` diperbarui.
- [ ] Backup database produksi + uji restore drill (`pnpm backup:drill`).
- [ ] Deploy staging/produksi dicek: `/health/ready`, login owner, pairing,
      transaksi, sync, laporan, backup.
- [ ] APK release dibuild dengan keystore tetap dan diuji di perangkat.
- [ ] Image Docker API & web berhasil dibuild dan dijalankan.
- [ ] Dokumentasi deploy (LAN/VPS/Cloudflare Tunnel) dan troubleshooting dicek.

## Artefak rilis

- [ ] Tag Git `v1.0.0`.
- [ ] GitHub Release dengan catatan dari `CHANGELOG.md`.
- [ ] `app-release.apk` (bertanda tangan).
- [ ] Image Docker API & web (atau instruksi build).
- [ ] Catatan keterbatasan: desktop Tauri belum diverifikasi di CI, BLE/auto-update
      ditunda, 80 mm belum diuji.

## Setelah rilis

- [ ] Cek health produksi dan log error 24 jam pertama.
- [ ] Pantau issue/pilot feedback.
- [ ] Umumkan rilis (lihat `docs/announcement.md`).
- [ ] Siapkan branch `v1.1` untuk modifier/QRIS dinamis/multi-outlet.
