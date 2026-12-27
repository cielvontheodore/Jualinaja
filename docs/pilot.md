# Pilot UMKM (F9)

Panduan menjalankan pilot 2–3 toko sebelum rilis v1.0.

## Tujuan pilot

- Membuktikan ≥ 100 transaksi nyata tanpa kehilangan data.
- Menemukan bug alur nyata (offline, printer, HP, pembayaran, stok).
- Mendapat ≥ 1 toko yang mau lanjut memakai.

## Peran

- **Fasilitator** (kamu): onboarding, pendampingan 3–5 hari, kumpul feedback.
- **Owner toko**: akun owner, pairing perangkat, cek laporan.
- **Kasir**: transaksi harian di desktop/Android.
- **Agent/developer**: perbaikan bug cepat.

## Persiapan per toko

1. Siapkan server (Cloudflare Tunnel / VPS / laptop LAN) dan domain HTTPS.
2. Backup database server sebelum mulai.
3. Onboarding owner di `/sinkronisasi` (iPhone owner / browser).
4. Pairing desktop kasir + Android kasir.
5. Set printer thermal (WebUSB/Serial/LAN) dan cetak tes.
6. Impor produk lewat CSV (`docs/pilot/template-produk.csv`) atau input manual.
7. Atur pajak, metode bayar, footer struk, pengguna/PIN.
8. Isi checklist `docs/pilot/checklist-toko.md`.

## Ritme pilot 3–5 hari

- **Hari 0**: onboarding + uji 1 transaksi + backup.
- **Hari 1–3**: transaksi nyata; catat feedback harian
  (`docs/pilot/form-feedback-harian.md`); cek sync/laporan tiap tutup toko.
- **Hari 4–5**: perbaikan bug kritis + tuning; uji restore backup; wawancara
  singkat owner.
- Setiap malam: backup server, cek `/health/ready`, cek outbox/konflik.

## Triage bug

- **Kritis (P0)**: data hilang, tidak bisa bayar, sync macet total → perbaiki
  segera / rollback.
- **Tinggi (P1)**: struk salah, laporan salah angka, printer gagal total.
- **Sedang (P2)**: UI membingungkan, performa lambat.
- **Rendah (P3)**: kosmetik/copy.

Kumpulkan minimal: langkah reproduksi, perangkat, screenshot, log
(`adb logcat`/console/docker logs).

## Exit criteria F9

- [ ] ≥ 100 transaksi nyata di pilot tanpa kehilangan data.
- [ ] ≥ 1 toko bersedia lanjut memakai.
- [ ] Tidak ada bug kritis/tinggi terbuka.
- [ ] Restore backup menghasilkan data identik.
- [ ] Rilis v1.0 tersedia: tag, changelog, APK release, image Docker, panduan.
