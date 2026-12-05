# Fitur — Jualinaja

> Status: draft v0.1 · 5 Desember 2026
> Dokumen terkait: [techstack.md](./techstack.md) · [architecture.md](./architecture.md) · [functionalities.md](./functionalities.md) · [implementation-plan.md](./implementation-plan.md)

## 1. Ringkasan produk

Jualinaja adalah aplikasi kasir **gratis, open source, dan offline-first** untuk UMKM Indonesia. Satu aplikasi yang sama dipakai di HP, tablet, laptop, dan PC toko. Data tersinkron antar-device saat online, tetapi kasir tidak pernah berhenti melayani pembeli karena internet mati.

**Yang membuatnya berbeda**

- Bisa dipakai tanpa langganan dan tanpa cloud wajib: self-host di VPS murah atau mini PC toko.
- Semua fitur inti bekerja offline, termasuk cetak struk dan laporan.
- Pembayaran mengikuti realitas UMKM: tunai, QRIS statis (manual), QRIS dinamis (opsional via PJP), kartu/EDC manual, dan pembayaran campuran.
- Dibangun untuk hardware yang benar-benar dipakai: printer thermal 58/80 mm, scanner barcode, cash drawer.

**Bukan tujuan produk**

- Bukan sistem akuntansi lengkap (jurnal, neraca, pajak korporat).
- Bukan platform e-commerce atau marketplace.
- Bukan pengganti mesin EDC bank.
- Bukan SaaS berlangganan (walaupun skema memungkinkan).

## 2. Persona

| Persona                            | Kebutuhan utama                                                        | Hambatan saat ini                                                                 |
| ---------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **Bu Rina — pemilik warung makan** | Tahu penjualan harian, stok bahan, laba kasar; tidak mau bayar bulanan | Buku catatan hilang, tidak tahu menu terlaris, hp sering jadi satu-satunya device |
| **Mas Adi — kasir toko kelontong** | Layani antrean cepat, scan barcode, cetak struk, hitung uang kembalian | Aplikasi kasir lambat, butuh internet, printer tidak terdeteksi                   |
| **Pak Hendra — pemilik 2 cabang**  | Lihat rekap semua cabang, kontrol harga dan stok                       | Data tiap cabang terpisah, tidak ada kontrol akses                                |
| **Sari — admin/keuangan**          | Laporan per shift/metode bayar, ekspor Excel, audit void               | Rekap manual dari struk, rawan salah                                              |
| **Kontributor open source**        | Kode jelas, bisa dijalankan lokal, tidak ada vendor lock-in            | Proyek POS sering bergantung layanan berbayar                                     |

## 3. Prinsip pengalaman

1. **Kasir dulu, baru fitur.** Alur jual → bayar → cetak maksimal 3 interaksi setelah keranjang siap.
2. **Keyboard & sentuh setara.** Semua aksi punya shortcut dan target sentuh ≥ 44 px.
3. **Jaringan bukan penghalang.** Tidak ada tombol yang disable hanya karena offline. Status offline terlihat, tetapi tidak mengganggu.
4. **Uang tidak boleh hilang diam-diam.** Mutasi yang gagal sync selalu terlihat dan bisa ditindaklanjuti.
5. **Sedikit konfigurasi.** Default cerdas untuk Indonesia: Rupiah, `Asia/Jakarta`, pajak 0% (dapat diubah), pembulatan 100.
6. **Transparan.** Setiap void, refund, diskon manual, dan perubahan harga tercatat.

## 4. Peta modul

```
Autentikasi & Perangkat ─┐
Katalog & Harga          ├── Penjualan (POS) ── Pembayaran ── Struk
Pelanggan                │        │
Inventori ───────────────┘        ├── Shift & Kas
                                  ├── Refund / Void
Laporan & Ekspor                  └── Sinkronisasi
Pengaturan & Pengguna
```

## 5. Prioritas fitur (MoSCoW)

Legenda: **M** = Must (MVP v1.0), **S** = Should (v1.1), **C** = Could (v2), **W** = Won't (untuk sekarang).

### 5.1 Autentikasi, pengguna, perangkat

| ID        | Fitur                                | Prioritas | Kriteria penerimaan ringkas                                             |
| --------- | ------------------------------------ | --------- | ----------------------------------------------------------------------- |
| F-AUTH-01 | Login owner/admin (email + password) | M         | Bisa login/logout; sesi bertahan; pesan error aman                      |
| F-AUTH-02 | Login kasir dengan PIN 6 digit       | M         | PIN salah 5× mengunci 5 menit; PIN hanya di device terpasang            |
| F-AUTH-03 | Pairing device via QR + kode 6 digit | M         | Token sekali pakai, kedaluwarsa 5 menit, persetujuan owner              |
| F-AUTH-04 | Manajemen pengguna & role            | M         | Owner dapat membuat/menonaktifkan user; role owner/admin/cashier/viewer |
| F-AUTH-05 | Cabut device                         | M         | Device tercabut tidak bisa sync; data lokalnya bisa dihapus             |
| F-AUTH-06 | Audit log aktivitas sensitif         | M         | Void, refund, diskon manual, ubah harga, shift, user tercatat           |
| F-AUTH-07 | Approval PIN untuk aksi sensitif     | M         | Void/refund/diskon di atas batas minta PIN admin/owner                  |
| F-AUTH-08 | Login biometrik (WebAuthn/passkey)   | C         | Opsional setelah login pertama                                          |
| F-AUTH-09 | 2FA untuk owner                      | S         | TOTP                                                                    |

### 5.2 Katalog

| ID       | Fitur                                            | Prioritas | Kriteria penerimaan ringkas                             |
| -------- | ------------------------------------------------ | --------- | ------------------------------------------------------- |
| F-CAT-01 | Kategori produk                                  | M         | CRUD, urutan, tampil di grid POS                        |
| F-CAT-02 | Produk: nama, SKU, barcode, satuan, harga, biaya | M         | CRUD; barcode unik; produk nonaktif tidak muncul di POS |
| F-CAT-03 | Varian produk (ukuran, rasa, warna)              | M         | Harga & SKU per varian; pilih varian saat jual          |
| F-CAT-04 | Gambar produk                                    | M         | Upload/kompres; tampil di grid; fallback inisial        |
| F-CAT-05 | Pajak per produk (rate, inklusif/eksklusif)      | M         | Total benar untuk kedua mode; laporan pajak             |
| F-CAT-06 | Modifier/add-on (topping, level pedas)           | M         | Grup modifier min/max, wajib/opsional, harga tambahan   |
| F-CAT-07 | Impor produk CSV                                 | M         | Template, validasi baris, laporan hasil, idempoten      |
| F-CAT-08 | Harga bertingkat (retail/grosir/member)          | S         | Pilih tier saat transaksi                               |
| F-CAT-09 | Diskon terjadwal / kode promo                    | S         | Periode, minimum belanja, batas pemakaian               |
| F-CAT-10 | Bundling / paket produk                          | C         | Harga paket, stok komponen                              |
| F-CAT-11 | Resep / BOM (bahan baku)                         | C         | Stok bahan berkurang dari penjualan menu                |

### 5.3 Pelanggan

| ID       | Fitur                                   | Prioritas | Kriteria penerimaan ringkas                    |
| -------- | --------------------------------------- | --------- | ---------------------------------------------- |
| F-CUS-01 | Data pelanggan opsional (nama, telepon) | M         | Bisa jual tanpa pelanggan; pencarian cepat     |
| F-CUS-02 | Riwayat transaksi pelanggan             | M         | Daftar order + total belanja                   |
| F-CUS-03 | Poin loyalitas                          | S         | Aturan poin, tukar poin, saldo akurat          |
| F-CUS-04 | Struk via WhatsApp/email                | M         | Deep link WA berisi teks struk; email via SMTP |

### 5.4 Penjualan (POS)

| ID       | Fitur                                                    | Prioritas | Kriteria penerimaan ringkas                         |
| -------- | -------------------------------------------------------- | --------- | --------------------------------------------------- |
| F-POS-01 | Grid produk + pencarian + kategori                       | M         | Cari < 100 ms untuk 10 ribu SKU                     |
| F-POS-02 | Scan barcode (HID & kamera)                              | M         | Scan langsung menambah qty jika sudah ada           |
| F-POS-03 | Keranjang: qty, catatan, hapus, ubah harga (dengan izin) | M         | Subtotal & total update instan                      |
| F-POS-04 | Diskon item & order (persen/nominal)                     | M         | Tidak melebihi batas; alokasi pajak benar           |
| F-POS-05 | Pajak & service charge                                   | M         | Mode inklusif/eksklusif; service charge opsional    |
| F-POS-06 | Pembulatan total                                         | M         | Konfigurasi 0/100/500/1000; selisih tercatat        |
| F-POS-07 | Simpan/tahan order (hold) & panggil                      | M         | Beberapa order tertahan; label meja/nama            |
| F-POS-08 | Pembayaran tunai + hitung kembalian                      | M         | Numerik cepat, tombol nominal, kembalian benar      |
| F-POS-09 | Pembayaran campuran (split tender)                       | M         | Beberapa payment; total terbayar = total            |
| F-POS-10 | QRIS statis manual                                       | M         | Tampilkan QR merchant; kasir konfirmasi + referensi |
| F-POS-11 | QRIS dinamis via PJP                                     | S         | Buat charge, tampilkan QR, status otomatis          |
| F-POS-12 | Kartu/EDC/transfer manual                                | M         | Catat metode + referensi; tidak memproses kartu     |
| F-POS-13 | Cetak struk thermal 58/80 mm                             | M         | ESC/POS via USB/serial/BLE/TCP; test print          |
| F-POS-14 | Cetak ulang struk                                        | M         | Dari riwayat; watermark "SALINAN"                   |
| F-POS-15 | Struk digital (WA/email/PDF)                             | M         | Link/teks; PDF via print-to-PDF                     |
| F-POS-16 | Buka cash drawer                                         | M         | Via printer kick; tercatat di audit                 |
| F-POS-17 | Mode cepat (quick sale)                                  | S         | Transaksi tanpa pilih produk (nominal bebas)        |
| F-POS-18 | Pesanan meja / nomor antrean                             | C         | Untuk F&B                                           |
| F-POS-19 | Self-order QR menu                                       | C         | Pelanggan pesan dari HP                             |

### 5.5 Shift & kas

| ID       | Fitur                                  | Prioritas | Kriteria penerimaan ringkas                     |
| -------- | -------------------------------------- | --------- | ----------------------------------------------- |
| F-SHF-01 | Buka shift dengan kas awal             | M         | Satu shift aktif per device                     |
| F-SHF-02 | Tutup shift + hitung kas fisik         | M         | Expected vs counted vs selisih; kunci transaksi |
| F-SHF-03 | Cash in/out (setor, ambil, petty cash) | M         | Wajib alasan; memengaruhi expected cash         |
| F-SHF-04 | Rekap shift (penjualan per metode)     | M         | Cetak/ekspor                                    |
| F-SHF-05 | Multi-shift paralel per outlet         | S         | Beberapa kasir, rekap per shift                 |

### 5.6 Refund, void, dan koreksi

| ID       | Fitur                              | Prioritas | Kriteria penerimaan ringkas                          |
| -------- | ---------------------------------- | --------- | ---------------------------------------------------- |
| F-RFN-01 | Void transaksi belum selesai shift | M         | Butuh approval; stok kembali; audit                  |
| F-RFN-02 | Refund penuh/sebagian              | M         | Pilih item & qty; restock opsional; payment reversal |
| F-RFN-03 | Alasan refund wajib                | M         | Daftar alasan + catatan                              |
| F-RFN-04 | Refund tunai memengaruhi kas shift | M         | Expected cash turun sesuai nominal                   |
| F-RFN-05 | Retur tanpa struk (manual)         | S         | Butuh approval + catatan                             |

### 5.7 Inventori

| ID       | Fitur                               | Prioritas | Kriteria penerimaan ringkas                        |
| -------- | ----------------------------------- | --------- | -------------------------------------------------- |
| F-INV-01 | Lacak stok per produk/varian/outlet | M         | Penjualan mengurangi, refund menambah              |
| F-INV-02 | Penyesuaian stok manual             | M         | Wajib alasan; movement tercatat                    |
| F-INV-03 | Peringatan stok rendah              | M         | Ambang per produk; badge di POS                    |
| F-INV-04 | Stock opname                        | M         | Hitung fisik, hasilkan koreksi, ekspor             |
| F-INV-05 | Riwayat pergerakan stok             | M         | Filter tipe/tanggal/produk                         |
| F-INV-06 | Supplier & pembelian                | S         | Purchase order sederhana, penerimaan menambah stok |
| F-INV-07 | Transfer antar-outlet               | S         | Dua movement atomik                                |
| F-INV-08 | Batch & kedaluwarsa                 | C         | FEFO, peringatan kadaluarsa                        |
| F-INV-09 | Resep/BOM                           | C         | Lihat F-CAT-11                                     |

### 5.8 Laporan & ekspor

| ID       | Fitur                          | Prioritas | Kriteria penerimaan ringkas                      |
| -------- | ------------------------------ | --------- | ------------------------------------------------ |
| F-RPT-01 | Ringkasan penjualan harian     | M         | Omzet, jumlah transaksi, rata-rata, per metode   |
| F-RPT-02 | Penjualan per produk/kategori  | M         | Qty, omzet, kontribusi                           |
| F-RPT-03 | Laporan per shift & kasir      | M         | Kas awal, penjualan, kas seharusnya, selisih     |
| F-RPT-04 | Laporan pajak & service charge | M         | Dasar pengenaan, nominal                         |
| F-RPT-05 | Laba kotor (omzet − HPP)       | M         | Berdasarkan cost snapshot saat jual              |
| F-RPT-06 | Ekspor CSV/Excel               | M         | Filter tanggal/outlet; file bisa dibuka di Excel |
| F-RPT-07 | Laporan stok & movement        | M         | Nilai persediaan (cost), stok rendah             |
| F-RPT-08 | Dashboard owner (multi-outlet) | S         | Perbandingan outlet, tren                        |
| F-RPT-09 | Laporan diskon & void          | S         | Deteksi penyalahgunaan                           |
| F-RPT-10 | Ekspor ke aplikasi akuntansi   | C         | Format umum (CSV jurnal sederhana)               |

### 5.9 Sinkronisasi & data

| ID       | Fitur                         | Prioritas | Kriteria penerimaan ringkas                                |
| -------- | ----------------------------- | --------- | ---------------------------------------------------------- |
| F-SYN-01 | Antrean offline otomatis      | M         | Transaksi tersimpan lokal, terkirim saat online            |
| F-SYN-02 | Indikator status sync         | M         | Online/offline, jumlah tertunda, terakhir sync             |
| F-SYN-03 | Halaman konflik & kegagalan   | M         | Lihat detail, coba lagi, ekspor                            |
| F-SYN-04 | Sinkron realtime antar-device | M         | Perubahan terlihat < 5 detik saat online (SSE/polling)     |
| F-SYN-05 | Full resync                   | M         | Hapus cache lokal (setelah outbox kosong), bootstrap ulang |
| F-SYN-06 | Backup otomatis harian        | M         | Server: pg_dump + storage; client: ekspor harian opsional  |
| F-SYN-07 | Backup/restore manual (file)  | M         | Ekspor SQLite/JSON, impor dengan validasi                  |
| F-SYN-08 | Mode standalone tanpa server  | C         | Desktop satu device                                        |

### 5.10 Pengaturan

| ID       | Fitur                           | Prioritas | Kriteria penerimaan ringkas                    |
| -------- | ------------------------------- | --------- | ---------------------------------------------- |
| F-SET-01 | Profil bisnis & outlet          | M         | Nama, alamat, telepon, logo, timezone          |
| F-SET-02 | Pajak & service charge          | M         | Default, inklusif/eksklusif, pembulatan        |
| F-SET-03 | Template struk                  | M         | Header/footer, logo, tampilkan pajak/kasir, QR |
| F-SET-04 | Setup printer per device        | M         | Koneksi, lebar, charset, test print            |
| F-SET-05 | Metode pembayaran aktif         | M         | Aktif/nonaktifkan tunai, QRIS, kartu, transfer |
| F-SET-06 | QRIS merchant (gambar statis)   | M         | Upload gambar, tampil di layar bayar           |
| F-SET-07 | Integrasi payment gateway       | S         | API key, webhook URL, mode sandbox/produksi    |
| F-SET-08 | Template WhatsApp/email         | S         | Variabel, pratinjau                            |
| F-SET-09 | Preferensi bahasa & format      | S         | id-ID/en, format tanggal                       |
| F-SET-10 | Pengaturan percetakan dapur/bar | C         | Printer terpisah per kategori                  |

## 6. User stories prioritas

**US-01 — Jual saat offline**
Sebagai kasir, saya ingin menambah produk, menerima tunai, dan mencetak struk saat internet mati, agar antrean tidak berhenti.
_Acceptance_: transaksi tercatat lokal, struk tercetak, badge "1 menunggu sinkron" muncul, dan setelah online transaksi muncul di device lain.

**US-02 — Scan barcode**
Sebagai kasir, saya ingin memindai barcode dan langsung menambah qty, agar tidak mencari nama produk.
_Acceptance_: fokus scan selalu siap; produk tidak dikenal menampilkan pesan + opsi cari manual; scanner HID dan kamera bekerja.

**US-03 — Pembayaran campuran**
Sebagai kasir, saya ingin menerima sebagian tunai dan sebagian QRIS, agar pelanggan bisa membayar dengan cara yang tersedia.
_Acceptance_: total terbayar tidak boleh kurang dari total; sisa/lebih tampil jelas; struk mencantumkan kedua metode.

**US-04 — Hitung kas tutup toko**
Sebagai kasir, saya ingin menutup shift dan memasukkan kas fisik, agar selisih langsung terlihat.
_Acceptance_: expected cash dihitung dari kas awal + tunai − refund − cash out; selisih wajib beralasan; rekap bisa dicetak.

**US-05 — Refund dengan persetujuan**
Sebagai kasir, saya ingin memproses refund, tetapi owner harus menyetujui, agar tidak disalahgunakan.
_Acceptance_: tanpa PIN admin, refund tidak bisa disimpan; stok dan kas menyesuaikan; audit mencatat approver.

**US-06 — Lihat performa toko**
Sebagai owner, saya ingin melihat omzet, produk terlaris, dan laba kotor hari ini, agar bisa mengambil keputusan cepat.
_Acceptance_: laporan dihitung dari data lokal (offline), filter tanggal/outlet, ekspor CSV.

**US-07 — Tambah device baru**
Sebagai owner, saya ingin menambahkan HP kasir baru dengan scan QR, agar tidak perlu mengetik password di device bersama.
_Acceptance_: QR kedaluwarsa 5 menit, persetujuan owner, device muncul di daftar dan bisa dicabut.

**US-08 — Perubahan harga dari device lain**
Sebagai admin, saya ingin diberi tahu jika harga produk baru saja diubah device lain, agar tidak menimpa perubahan.
_Acceptance_: simpan gagal dengan pesan konflik, tampilkan harga lokal vs server, pilihan muat ulang/terapkan.

## 7. Matriks prioritas rilis

### v0.1 — Internal / dogfood (akhir Fase 2)

- Katalog, keranjang, tunai, struk HTML, SQLite lokal, shift dasar, seed data.
- Belum ada sync, belum ada backend produksi.

### v0.5 — Beta tertutup (akhir Fase 7)

- Semua **M** kecuali beberapa item laporan lanjutan.
- Backend self-host, pairing, sync penuh, ESC/POS, QRIS statis, refund, inventori, laporan inti.
- Desktop + Android build.

### v1.0 — Rilis publik

- Seluruh **M** stabil, dokumentasi deploy, backup/restore teruji, 2–3 UMKM pilot.
- CI rilis semua platform, lisensi & panduan kontribusi.

### v1.1 — Setelah adopsi awal

- **S**: QRIS dinamis, harga bertingkat, supplier/pembelian, transfer outlet, poin loyalitas, dashboard multi-outlet, template WA/email, 2FA, multi-shift, quick sale, retur tanpa struk, laporan diskon/void.

### v2 — Eksperimental

- **C**: resep/BOM, batch/expiry, self-order QR, pesanan meja, bundling, standalone desktop, integrasi akuntansi, printer dapur, WebAuthn, ekspor pajak lanjutan.

### Tidak dikerjakan (W)

- Akuntansi double-entry penuh, payroll, marketplace/e-commerce, pemrosesan kartu langsung, AI forecasting, subscription billing.

## 8. Metrik keberhasilan

| Metrik                                           | Target 6 bulan  |
| ------------------------------------------------ | --------------- |
| Toko aktif (≥ 20 transaksi/minggu)               | 50              |
| Transaksi tersinkron tanpa intervensi            | > 99,5%         |
| Waktu jual rata-rata (scan → struk)              | < 60 detik      |
| Tingkat keberhasilan cetak pada perangkat teruji | > 98%           |
| Deployment self-host berhasil dalam 30 menit     | > 80% percobaan |
| Issues kritis data loss                          | 0               |
| Kontributor eksternal                            | ≥ 5             |

## 9. Keputusan produk

Keputusan berikut sudah dikunci untuk v1.0:

| Topik                | Keputusan                                                                        |
| -------------------- | -------------------------------------------------------------------------------- |
| Lisensi              | **AGPL-3.0-or-later**                                                            |
| Nama & branding      | **Jualinaja**, tagline “Jualin aja.” Domain utama `jualinaja.app`                |
| Pajak default        | **0%**, dapat diubah per outlet/produk; preset PPN 11% dan PB1 10%               |
| Fokus vertikal pilot | **Retail kelontong/minimarket**; F&B didukung dasar, modifier UI digeser ke v1.1 |
| QRIS                 | **Statis manual untuk MVP**; dinamis via PJP masuk v1.1                          |
| Mode standalone      | v2 (di luar MVP)                                                                 |

Implikasi retail: barcode, SKU, varian, satuan, stok, opname, dan laporan produk menjadi prioritas. Modifier F&B tetap ada di skema tetapi bukan fokus UI MVP.
