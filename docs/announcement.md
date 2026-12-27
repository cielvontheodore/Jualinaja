# Draf pengumuman rilis v1.0

> Ganti placeholder sebelum dipublikasikan.

**Judul:** Jualinaja 1.0 — kasir open source offline-first untuk UMKM Indonesia

Halo!

Jualinaja adalah aplikasi kasir open source (AGPL-3.0-or-later) untuk toko
kelontong dan minimarket. Jualan tetap jalan saat internet mati: data tersimpan
di SQLite lokal, lalu sinkron otomatis ke server sendiri saat online.

Fitur utama:

- POS: tunai, split tender, QRIS statis, diskon, catatan, tahan pesanan.
- Produk: barcode, label, impor CSV, harga bertingkat.
- Stok: penyesuaian, opname, stok rendah, riwayat movement.
- Laporan: omzet, laba kotor, kategori, shift, kasir, ekspor CSV.
- Multi-perangkat: owner di iPhone (PWA), kasir di desktop/Android.
- Self-host: Docker Compose di laptop/mini PC, VPS, atau Cloudflare Tunnel.
- Backup/restore + audit log + pengguna & PIN lokal.

Lisensi: AGPL-3.0-or-later. Kode, dokumentasi deploy, dan panduan kontribusi
tersedia di repositori ini.

Kami membuka pilot untuk 2–3 UMKM. Jika tertarik atau menemukan bug, buka issue
atau ikuti panduan di `docs/pilot.md`.

Terima kasih — Jualin **aja.**
