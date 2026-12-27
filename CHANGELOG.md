# Changelog

Semua perubahan penting proyek dicatat di file ini.

## [1.0.0] — 2026-12-27

Rilis pertama Jualinaja: POS offline-first untuk UMKM Indonesia.

### Ditambahkan

- **POS inti**: katalog lokal, varian read-only, scan barcode HID/kamera, keranjang,
  diskon item/pesanan, catatan, tahan/lanjutkan pesanan, tunai & split tender
  (QRIS statis manual, kartu/transfer/e-wallet), pembulatan.
- **Shift & kas**: buka/tutup shift, kas masuk/keluar, ringkasan kas, selisih.
- **Struk & pencetakan**: struk ESC/POS 58/80 mm, WebUSB/Web Serial, HTML print,
  struk digital WhatsApp/PDF, QRIS statis, footer struk, kebijakan tukar.
- **Produk**: tambah/edit/nonaktifkan, barcode EAN-13 internal, label barcode
  38×21 mm, impor CSV dengan preview, harga bertingkat bundle (3 = Rp 100.000).
- **Stok**: penyesuaian, opname + CSV, riwayat movement, nilai persediaan,
  stok rendah/minus, ambang per produk.
- **Void & refund**: void transaksi, refund parsial per item, pengembalian stok.
- **Laporan**: ringkasan hari ini, omzet, laba kotor, kategori, shift, kasir,
  metode bayar, produk terlaris, filter tanggal/kasir, ekspor CSV.
- **Pengaturan**: profil toko, pajak default inklusif/eksklusif + override produk,
  metode bayar aktif, pengguna + PIN lokal (PBKDF2), ganti kasir, audit log,
  backup/restore JSON.
- **Sync server**: Fastify + PostgreSQL 17 + Better Auth, onboarding owner,
  pairing device 6 digit, token device ber-hash, push/pull/bootstrap,
  idempotency `mutation_log`, `change_log`, SSE, resolusi konflik, rate limit,
  CORS native, `/health/metrics`.
- **Deploy**: Docker Compose LAN, VPS (Let's Encrypt), Cloudflare Tunnel
  (`infra/compose.tunnel.yaml`), backup/restore drill dengan checksum.
- **Native**: shell Tauri 2 dan Capacitor 8, SQLite native, printer USB/LAN
  desktop, APK release bertanda tangan lokal.
- **PWA**: manifest, service worker offline, ikon, dukungan Add to Home Screen
  iPhone (owner), CSP + COOP/COEP.
- **Dokumentasi**: arsitektur, fungsionalitas, deploy LAN/VPS/tunnel, backup,
  keamanan, troubleshooting, aksesibilitas, pilot kit.

### Diperbaiki

- Bug `@capacitor-community/sqlite` Android (`Couldn't read row 0 column -1`)
  dipatch di `patches/`.
- Layout dan tombol hapus harga bertingkat di layar sempit.
- Tombol “Buat kode untuk perangkat lain” tersedia setelah perangkat terhubung.
- Outbox bisnis lama tidak lagi muncul di ringkasan bisnis aktif.
- Mutation ID bisnis lain tidak membocorkan respons.
- React Query tidak lagi menahan mutation lokal saat offline (`networkMode: always`).
- Capacitor dinaikkan ke 8.7.2 untuk menutup advisory kritis.

### Diketahui belum / ditunda

- Cetak thermal BLE/USB native di Android; iOS native (butuh macOS).
- Auto-update & single instance Tauri; keychain/Keystore untuk token.
- Uji fisik printer desktop USB/LAN, 80 mm, OPFS Safari iOS di perangkat nyata.
- Multi-outlet UI, modifier produk, QRIS dinamis (v1.1).
- Build desktop Tauri belum diverifikasi di CI.
