# Fungsionalitas — Jualinaja

> Status: draft v0.1 · 5 Desember 2026
> Dokumen terkait: [techstack.md](./techstack.md) · [architecture.md](./architecture.md) · [features.md](./features.md) · [implementation-plan.md](./implementation-plan.md)

Dokumen ini mendefinisikan **perilaku sistem**: aturan hitung, state machine, alur langkah demi langkah, matriks izin, dan penanganan kasus tepi. Dokumen fitur menjawab "apa", dokumen ini menjawab "bagaimana tepatnya".

## 1. Peran & matriks izin

| Aksi                                | Owner | Admin |        Kasir        | Viewer |
| ----------------------------------- | :---: | :---: | :-----------------: | :----: |
| Jual (POS)                          |  ✅   |  ✅   |         ✅          |   ❌   |
| Terapkan diskon ≤ batas             |  ✅   |  ✅   |         ✅          |   ❌   |
| Diskon > batas / ubah harga         |  ✅   |  ✅   |       ⚠️ PIN        |   ❌   |
| Hold / panggil order                |  ✅   |  ✅   |         ✅          |   ❌   |
| Buka/tutup shift sendiri            |  ✅   |  ✅   |         ✅          |   ❌   |
| Buka/tutup shift kasir lain         |  ✅   |  ✅   |         ❌          |   ❌   |
| Cash in/out                         |  ✅   |  ✅   |  ✅ (alasan wajib)  |   ❌   |
| Void transaksi                      |  ✅   |  ✅   |       ⚠️ PIN        |   ❌   |
| Refund                              |  ✅   |  ✅   |       ⚠️ PIN        |   ❌   |
| Lihat riwayat semua kasir           |  ✅   |  ✅   | ❌ (hanya miliknya) |   ✅   |
| Kelola katalog & harga              |  ✅   |  ✅   |         ❌          |   ❌   |
| Impor/ekspor produk                 |  ✅   |  ✅   |         ❌          |   ❌   |
| Penyesuaian stok / opname           |  ✅   |  ✅   |         ❌          |   ❌   |
| Lihat laporan                       |  ✅   |  ✅   |    shift sendiri    |   ✅   |
| Ekspor laporan                      |  ✅   |  ✅   |         ❌          |   ✅   |
| Kelola pengguna & role              |  ✅   |  ❌   |         ❌          |   ❌   |
| Kelola device & pairing             |  ✅   |  ✅   |         ❌          |   ❌   |
| Pengaturan bisnis/outlet            |  ✅   |  ✅   |         ❌          |   ❌   |
| Pengaturan printer (device sendiri) |  ✅   |  ✅   |         ✅          |   ✅   |
| Backup/restore & full resync        |  ✅   |  ✅   |         ❌          |   ❌   |
| Lihat audit log                     |  ✅   |  ✅   |         ❌          |   ❌   |

`⚠️ PIN` = boleh memulai, tetapi butuh PIN owner/admin untuk menyetujui. Approval dicatat (`audit_logs.actor_id` = kasir, `approved_by` = approver).

**Batas default** (dapat diubah owner): diskon manual maksimum 10% atau Rp 20.000 per transaksi; ubah harga maksimum 10% dari harga master.

## 2. Aturan uang & perhitungan

### 2.1 Representasi

- Semua nominal disimpan sebagai **integer rupiah** (`BIGINT`). Tidak ada `float`.
- Persentase disimpan dalam **basis point** (`bps`): 11% = `1100`, 100% = `10000`.
- Kuantitas `NUMERIC(12,3)`; pembulatan kuantitas dilakukan saat menampilkan, bukan saat menyimpan.
- Pembulatan uang: **half-up** untuk nilai positif (`floor(x + 0.5)`), simetris untuk negatif.
- Alokasi diskon memakai **largest remainder method** agar jumlah bagian selalu sama dengan total diskon (tidak ada selisih 1 rupiah).

### 2.2 Urutan perhitungan (wajib, tidak boleh diubah)

```
1. unit_price      = harga varian (jika ada) + Σ harga modifier
2. line_gross      = unit_price × qty
3. line_discount   = diskon item (≤ line_gross)
4. line_net        = line_gross − line_discount
5. subtotal        = Σ line_net
6. order_discount  = min(diskon_order, subtotal)
7. alokasi order_discount ke tiap baris secara proporsional:
   d_i = largest_remainder(order_discount × line_net_i / subtotal)
8. taxable_base_i  = line_net_i − d_i
9. service_charge  = (subtotal − order_discount) × service_rate      [jika aktif]
10. jika service_charge_taxable: alokasikan service_charge ke baris
    proporsional terhadap taxable_base_i, lalu tambahkan ke taxable_base_i
11. pajak per baris:
     eksklusif : tax_i = half_up(taxable_base_i × rate_i / 10000)
     inklusif  : tax_i = half_up(taxable_base_i × rate_i / (10000 + rate_i))
                 (tidak menambah total; diekstrak dari harga)
12. total_sebelum_pembulatan =
      subtotal − order_discount + service_charge
      + Σ tax_i (hanya yang eksklusif)
13. rounding = round_to_nearest(total_sebelum_pembulatan, rounding_to)
               − total_sebelum_pembulatan        [bisa negatif]
14. total = total_sebelum_pembulatan + rounding
15. change = Σ payments(paid) − total               [hanya untuk tunai]
```

`orders` menyimpan: `subtotal` (Σ line_gross), `item_discount_total`, `order_discount_total`, `service_charge`, `tax_total` (semua pajak, termasuk inklusif), `rounding`, `total`. Total adalah nilai otoritatif dan harus lolos rekonsiliasi:

```
total = subtotal − item_discount_total − order_discount_total
        + service_charge + Σ(tax eksklusif) + rounding
```

`order_items.tax_amount` menyimpan pajak per baris dan `tax_inclusive` menyimpan mode, sehingga laporan bisa memisahkan pajak yang benar-benar ditambahkan.

### 2.3 Contoh

Harga menu Rp 25.000 (pajak 11% inklusif), qty 2, diskon order 10%, service 5% non-taxable, pembulatan 100.

```
line_net        = 50.000
order_discount  = 5.000
taxable_base    = 45.000
service         = 45.000 × 5% = 2.250
tax (inklusif)  = 45.000 × 1100 / 11100 = 4.459   (dieksrak, tidak ditambah)
total_sebelum   = 45.000 + 2.250 = 47.250
rounding        = 47.300 − 47.250 = +50
total           = 47.300
```

Contoh pajak eksklusif: subtotal 45.000, service 2.250 (taxable), pajak 11%:

```
base_pajak = 47.250
tax        = 5.198
total      = 47.250 + 5.198 = 52.448 → dibulatkan 52.400 (rounding −48)
```

## 3. State machine

### 3.1 Order

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> held: simpan / tahan
  held --> draft: panggil
  draft --> awaiting_payment: konfirmasi
  awaiting_payment --> paid: pembayaran cukup
  awaiting_payment --> draft: batal bayar
  paid --> completed: struk selesai / auto
  draft --> voided: void
  held --> voided: void
  awaiting_payment --> voided: void / kedaluwarsa
  completed --> [*]
  voided --> [*]
  note right of completed: refund dicatat terpisah<br/>tidak mengubah status order
```

Aturan:

- `completed` bersifat final. Void hanya untuk `draft`, `held`, `awaiting_payment`, dan `paid` yang belum masuk shift tertutup.
- Refund tidak mengubah status order; `refunded_total` dan tabel `refunds` menjadi sumber kebenaran.
- Order `awaiting_payment` karena QRIS dinamis kedaluwarsa otomatis setelah 15 menit (job) dan kembali ke `draft`/`voided` sesuai kebijakan outlet.

### 3.2 Payment

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> paid: tunai / webhook / konfirmasi manual
  pending --> failed: provider gagal
  pending --> expired: melewati expires_at
  paid --> refunded: refund penuh
  paid --> partially_refunded: refund sebagian
  failed --> [*]
  expired --> [*]
```

- Tunai langsung `paid` (atomik dengan order).
- QRIS dinamis: `pending` sampai webhook/polling.
- QRIS statis/manual: kasir menekan "Sudah dibayar" → `paid`, `provider=manual`, referensi wajib.

### 3.3 Shift

```mermaid
stateDiagram-v2
  [*] --> open
  open --> closed: tutup shift (kas dihitung)
  closed --> [*]
```

- Satu shift `open` per device. Device lain boleh punya shift sendiri di outlet yang sama.
- Setelah `closed`, transaksi tidak bisa ditambah/diubah; koreksi lewat refund atau penyesuaian baru.

### 3.4 Outbox sync

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> in_flight: dikirim
  in_flight --> acked: 2xx
  in_flight --> retry: network / 5xx
  retry --> in_flight: backoff habis
  in_flight --> failed: 4xx validasi / konflik permanen
  failed --> pending: pengguna memperbaiki & coba lagi
  acked --> [*]
```

### 3.5 Device

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> active: disetujui owner
  pending --> revoked: ditolak / kedaluwarsa
  active --> revoked: dicabut
  revoked --> [*]
```

## 4. Alur utama

### 4.1 Login & pairing device

**Login owner/admin (device baru)**

1. Buka app → "Masuk" → email + password.
2. Server mengembalikan access token + refresh token; token disimpan di secure storage.
3. Jika belum ada device aktif untuk perangkat ini → masuk alur pairing.
4. Pilih bisnis + outlet → unduh data awal (bootstrap) dengan progress bar.
5. Set PIN 6 digit untuk membuka app selanjutnya.

**Pairing device kasir**

1. Owner: Settings → Perangkat → "Tambah Perangkat" → tampil QR + kode 6 digit.
2. Device kasir: "Hubungkan ke Toko" → scan QR / masukkan kode.
3. Device mengirim nama, platform, versi app.
4. Owner melihat permintaan dan menyetujui.
5. Device menerima refresh token + profil + daftar outlet → bootstrap → siap.
6. QR/kode kedaluwarsa 5 menit dan sekali pakai.

**Aturan**

- Maksimum 10 device aktif per bisnis (dapat diubah).
- Device yang dicabut: sync ditolak `403 DEVICE_REVOKED`; data lokal ditawarkan untuk dihapus; transaksi yang belum terkirim harus diekspor manual sebelum penghapusan.
- PIN salah 5× → kunci 5 menit; 10× → keluar dari sesi lokal, harus login ulang (online) atau minta owner reset.

### 4.2 Buka shift

1. Kasir memilih outlet (jika lebih dari satu).
2. Sistem menampilkan shift aktif jika ada; jika tidak, form "Buka Shift".
3. Input kas awal (default 0, quick buttons).
4. Konfirmasi → `shifts.status=open`, `opening_float` tersimpan, audit dicatat.
5. Jika device offline, shift tetap dibuat lokal dan disinkronkan nanti.

**Aturan**: tidak boleh ada dua shift `open` untuk device yang sama. Menutup shift yang masih punya order `held`/`awaiting_payment` menampilkan peringatan dan opsi menyelesaikan atau membatalkan order tersebut.

### 4.3 Penjualan (POS)

1. Fokus otomatis ke kolom scan/cari. Scan barcode atau ketik nama/SKU.
2. Produk tanpa varian → langsung masuk keranjang. Produk bervarian → bottom sheet pilih varian. Produk dengan modifier → sheet pilih modifier (validasi min/max).
3. Scan produk yang sudah ada → qty +1 (kecuali varian/modifier berbeda → baris baru).
4. Ubah qty (tombol +/− atau input), catatan per item, hapus item.
5. Diskon item: persen/nominal. Diskon order: persen/nominal. Jika melebihi batas → minta PIN approver.
6. Pajak, service charge, dan pembulatan dihitung ulang setiap perubahan keranjang.
7. "Tahan" menyimpan order `held` dengan label (nama/meja/nomor) dan mengosongkan keranjang.
8. "Bayar" membuka layar pembayaran.

**Aturan**

- Harga produk di-snapshot saat item ditambahkan; perubahan harga master tidak mengubah keranjang berjalan.
- Qty boleh desimal untuk produk dengan satuan kg/liter; default 3 desimal.
- Qty negatif tidak diizinkan; koreksi lewat hapus/refund.
- Keranjang kosong tidak bisa dibayar.
- Maksimum 200 baris per order (perlindungan performa).
- Jika stok lokal tidak cukup → konfirmasi "Stok tercatat kurang. Lanjutkan?" (kebijakan `allow_negative_stock`, default aktif dengan peringatan).

### 4.4 Pembayaran

**Tunai**

1. Pilih "Tunai" → input diterima (quick buttons: uang pas, 10rb, 20rb, 50rb, 100rb, nominal bulat ke atas).
2. Sistem menghitung kembalian = diterima − total.
3. Konfirmasi → order `completed`, payments `paid`, struk ditawarkan.
4. Diterima < total → tombol konfirmasi disabled, tampilkan kekurangan.

**Split tender**

1. Tambah metode pembayaran satu per satu (tunai/QRIS/kartu/transfer).
2. Setiap baris punya nominal; total terbayar ditampilkan berjalan.
3. Sisa = total − terbayar. Bisa "Isi sisa dengan tunai".
4. Konfirmasi hanya aktif jika terbayar ≥ total. Kelebihan hanya boleh dari tunai dan menjadi kembalian.
5. Semua payment ditulis dalam satu transaksi.

**QRIS statis (manual)**

1. Pilih QRIS → tampil gambar QR merchant (dari settings per outlet) + total.
2. Pelanggan scan dan memasukkan nominal yang sama dengan total, lalu membayar di aplikasi bank/e-wallet.
3. Kasir menekan "Sudah Dibayar" → wajib isi referensi/4 digit terakhir (dapat diatur) → payment `paid` (`provider=manual`, `verification_status=unverified`).
4. Rekonsiliasi: owner/admin mencocokkan daftar QRIS manual per shift dengan mutasi bank, lalu menandai `verified`.
5. Jika pelanggan gagal bayar → "Batal" → kembali ke pemilihan metode.

**QRIS dinamis (jika PJP aktif)**

1. Pilih QRIS → client membuat order lokal + payment `pending`.
2. Online: minta charge ke API → tampil QR + countdown 15 menit + status "Menunggu pembayaran".
3. Webhook/polling → `paid` → layar berubah, struk otomatis.
4. `expired` → tawarkan buat ulang atau ganti metode.
5. Offline: QRIS dinamis tidak tersedia; UI menawarkan QRIS statis.

**Kartu/EDC & transfer**

1. Pilih metode → input referensi (wajib) + catatan opsional.
2. Konfirmasi → `paid` manual. Tidak ada integrasi pemrosesan kartu.

### 4.5 Struk

**Isi minimum**

- Nama bisnis, alamat, telepon; nomor struk; tanggal/jam; nama kasir; nomor shift.
- Item: nama, varian, modifier, qty, harga, diskon, subtotal.
- Subtotal, diskon, service charge, pajak (dan mode), pembulatan, total.
- Metode pembayaran + nominal + kembalian.
- Footer kustom, QR ke struk digital (opsional), "Terima kasih".
- Salinan: watermark "SALINAN".

**Alur cetak**

1. Setelah pembayaran sukses → coba printer default device.
2. Jika belum dikonfigurasi → dialog pilih printer / cetak HTML.
3. Sukses → status "Tercetak". Gagal → toast dengan "Coba lagi" / "Cetak HTML" / "Lewati".
4. Transaksi tidak pernah dibatalkan karena gagal cetak.
5. Cetak ulang dari detail transaksi; setiap cetak ulang dicatat (jumlah salinan).

**Kanvas**

- 58 mm: 32 karakter/baris (font A), logo maksimum 384 px.
- 80 mm: 48 karakter/baris, logo maksimum 576 px.
- Karakter non-ASCII di luar charset printer diganti `?`; emoji disaring.
- Logo di-dither otomatis ke 1-bit.

### 4.6 Hold & panggil order

- Hold menyimpan snapshot keranjang + label; status `held`.
- Daftar hold menampilkan label, total, waktu, kasir.
- Panggil → kembali ke `draft`, keranjang dimuat, harga tetap snapshot.
- Hold otomatis kedaluwarsa setelah 24 jam (dapat diatur) → `voided` dengan alasan `expired_hold`, audit.
- Hold tidak mengurangi stok sampai dibayar.

### 4.7 Void

1. Buka detail transaksi → "Void".
2. Pilih alasan (wajib) + catatan.
3. Jika perlu, minta PIN approver.
4. Sistem: cek shift masih `open`, belum ada refund, dan order bukan `completed` yang sudah masuk tutup buku → jika tidak memenuhi, tawarkan refund.
5. Tulis `voided_at`, `void_reason`, balikkan stok (`stock_movements` tipe `refund`), batalkan payment, audit.
6. Order hilang dari laporan penjualan bersih, tetap terlihat di laporan void.

### 4.8 Refund

1. Buka transaksi `completed` → "Refund".
2. Pilih item + qty (tidak melebihi qty yang belum direfund), atau refund penuh.
3. Pilih metode pengembalian: tunai (dari kas shift aktif), atau balik ke metode asal (manual, di luar sistem).
4. Centang "Kembalikan stok" (default aktif untuk produk berstok).
5. Alasan wajib + PIN approver.
6. Sistem membuat `refunds`, `refund_items`, `refund_payments`, `stock_movements`, audit; `refunded_total` order bertambah.
7. Refund tunai mengurangi expected cash shift; jika shift sudah tutup → refund tercatat sebagai kewajiban, dibayar dari shift berikutnya, dan diberi tanda.
8. Refund tidak bisa melebihi `paid_total`; refund berulang dijumlahkan.

### 4.9 Tutup shift

1. Kasir membuka "Tutup Shift".
2. Sistem menampilkan ringkasan: kas awal, penjualan tunai, refund tunai, cash in/out, expected cash.
3. Input kas fisik yang dihitung; sistem menghitung selisih.
4. Jika selisih ≠ 0 → wajib catatan.
5. Konfirmasi → `closed`, rekap bisa dicetak/diekspor, device tidak bisa transaksi sampai shift baru dibuka.
6. Tutup shift offline tetap sah; sinkron nanti.

```
expected_cash = opening_float
              + Σ(payments tunai paid pada shift)
              + Σ(cash_in)
              − Σ(cash_out)
              − Σ(refund tunai pada shift)
difference    = counted_cash − expected_cash
```

### 4.10 Inventori

**Movement otomatis**

| Kejadian                     | Tipe                           | qty_delta |
| ---------------------------- | ------------------------------ | --------- |
| Penjualan                    | `sale`                         | −qty      |
| Refund dengan restock        | `refund`                       | +qty      |
| Void                         | `refund`                       | +qty      |
| Penyesuaian manual           | `adjustment`                   | ±         |
| Opname                       | `opname`                       | selisih   |
| Pembelian diterima (v1.1)    | `purchase_receive`             | +qty      |
| Transfer keluar/masuk (v1.1) | `transfer_out` / `transfer_in` | −/+       |

**Aturan**

- `stock_levels` tidak pernah diubah langsung; selalu `stock_movements` lalu recompute `qty = Σ qty_delta` (di-cache dengan trigger/aplikasi).
- Opname: kasir/admin menghitung fisik; sistem membuat satu movement koreksi per produk yang selisih; hasil bisa diekspor.
- Stok negatif diizinkan (default) tetapi ditandai merah dan masuk laporan "stok minus".
- Produk `track_stock=false` tidak menghasilkan movement.

### 4.11 Sinkronisasi

**Pemicu**: app dibuka/focus, jaringan pulih, setelah transaksi, setiap 30 detik saat online, sinyal SSE.

**Siklus**

1. Cek device `active` dan token valid.
2. Kirim outbox (maks. 50 command / 1 MB), urut sesuai pembuatan.
3. Terima hasil per command:
   - `applied` → tandai acked, perbarui versi lokal.
   - `conflict` → pindahkan ke `sync_conflicts`, tampilkan badge.
   - `error` → retry (5xx/jaringan) atau failed (4xx).
4. Pull `change_log` sejak cursor, terapkan snapshot secara idempoten dalam transaksi.
5. Simpan cursor baru.
6. Perbarui UI: waktu sync terakhir, jumlah pending, status.

**Yang terlihat pengguna**

- Banner tipis: `Offline — 3 transaksi menunggu` atau `Tersinkron 10:42`.
- Halaman Sync: daftar antrean, error, tombol "Coba lagi", "Ekspor data tertunda", "Resync penuh".
- Konflik katalog: dialog diff dengan pilihan "Muat ulang" (buang perubahan lokal) atau "Terapkan ulang" (kirim dengan versi terbaru).

**Yang tidak boleh terjadi**

- Menghapus outbox otomatis.
- Menolak penjualan tunai yang sudah selesai hanya karena stok negatif.
- Menimpa data lokal yang belum terkirim tanpa memberi tahu pengguna.

### 4.12 Laporan

- Semua laporan dihitung dari SQLite lokal → bekerja offline.
- Filter: rentang tanggal (default hari ini), outlet, kasir, metode bayar, kategori.
- Zona waktu bisnis (`Asia/Jakarta` default); batas hari mengikuti zona waktu, bukan UTC.
- Laporan penjualan memakai `client_created_at` untuk tanggal bisnis dan `server_created_at` hanya untuk audit.
- Ekspor CSV/Excel dibuat di client (tanpa server), dengan nama file `jualinaja-{outlet}-{yyyyMMdd}-{jenis}.csv`.
- Angka uang diekspor sebagai integer rupiah tanpa pemisah ribuan agar aman di Excel Indonesia (kolom terpisah).

### 4.13 Backup & restore

**Server**

- Harian 02:00: `pg_dump` kompresi + `mc mirror` bucket → retensi 30 hari, opsional offsite S3.
- Restore: script `restore.sh` memverifikasi checksum, menghentikan API, restore, migrasi, health check.
- Uji restore terjadwal bulanan di staging.

**Client**

- Ekspor manual: file SQLite (Tauri/mobile) atau JSON lengkap (web) berisi data + cursor + versi skema.
- Impor: validasi versi skema, cek duplikat ID, mode "gabung" (default) atau "ganti".
- Peringatan: restore dari file lama dapat membuat outbox ganda; ID mutasi mencegah duplikasi di server.

### 4.14 Pengaturan printer

1. Settings → Printer → "Tambah".
2. Pilih koneksi: USB, Serial, Bluetooth, Network (desktop), atau HTML.
3. Pilih perangkat dari daftar; simpan nama.
4. Pilih lebar (58/80), charset, jumlah salinan, cetak logo.
5. "Test Print" → kirim struk contoh berisi teks, garis, dan barcode.
6. Jika gagal → panduan troubleshooting per koneksi.

Konfigurasi disimpan per device (bukan per bisnis) karena tiap kasir bisa beda printer.

## 5. Matriks kemampuan offline

| Fitur                     | Offline | Catatan                                         |
| ------------------------- | :-----: | ----------------------------------------------- |
| Jual, diskon, split tunai |   ✅    | Semua ditulis lokal                             |
| QRIS statis manual        |   ✅    | Butuh gambar QR tersimpan                       |
| QRIS dinamis              |   ❌    | Butuh PJP online; tawarkan statis               |
| Kartu/EDC manual          |   ✅    | Hanya pencatatan                                |
| Cetak struk               |   ✅    | Jika printer lokal terpasang                    |
| Refund / void             |   ✅    | Shift harus masih open                          |
| Buka/tutup shift          |   ✅    | Sinkron nanti                                   |
| Katalog & harga           |   ✅    | Konflik diselesaikan saat online                |
| Stok & opname             |   ✅    | Mungkin negatif; rekonsiliasi nanti             |
| Laporan & ekspor          |   ✅    | Dari SQLite lokal                               |
| Struk WhatsApp            |   ⚠️    | Deep link jalan; pengiriman tergantung jaringan |
| Struk email               |   ❌    | Butuh SMTP                                      |
| Manajemen user/device     |   ❌    | Butuh server (kecuali PIN lokal)                |
| Pairing device baru       |   ❌    | Butuh server                                    |
| Backup ke cloud           |   ❌    | Ekspor file lokal tetap bisa                    |
| Lihat data device lain    |   ⚠️    | Data terakhir yang tersinkron                   |

## 6. Validasi & batasan

| Field / aksi            | Aturan                                                 |
| ----------------------- | ------------------------------------------------------ |
| Nama produk             | 1–120 karakter, wajib                                  |
| SKU                     | ≤ 40 karakter, unik per bisnis (case-insensitive)      |
| Barcode                 | ≤ 64 karakter, unik per bisnis; boleh kosong           |
| Harga                   | ≥ 0, ≤ 1.000.000.000; integer                          |
| Qty                     | > 0, ≤ 100.000; maks. 3 desimal                        |
| Diskon                  | 0–100% atau 0–total; tidak boleh membuat total negatif |
| Kas awal / kas fisik    | ≥ 0, ≤ 1.000.000.000                                   |
| PIN                     | tepat 6 digit angka                                    |
| Nomor telepon pelanggan | opsional, 6–20 digit/`+`                               |
| Catatan                 | ≤ 500 karakter                                         |
| Jumlah baris order      | ≤ 200                                                  |
| Ukuran gambar produk    | ≤ 2 MB sebelum kompresi; disimpan ≤ 512 KB WebP        |
| Batch sync              | ≤ 50 command / 1 MB                                    |
| Idempotency key         | UUIDv7, unik per bisnis, retensi 30 hari               |

## 7. Penanganan error

| Kode                | Konteks          | Perilaku UI                                     | Retry                |
| ------------------- | ---------------- | ----------------------------------------------- | -------------------- |
| `NETWORK_OFFLINE`   | Sync             | Banner offline, antrean bertambah               | Otomatis saat online |
| `TOKEN_EXPIRED`     | API              | Minta login ulang; penjualan tetap jalan        | Setelah login        |
| `DEVICE_REVOKED`    | Sync             | Blokir sync, tawarkan ekspor & hapus data       | Tidak                |
| `VERSION_CONFLICT`  | Katalog/settings | Dialog diff, muat ulang/terapkan ulang          | Manual               |
| `DUPLICATE_NUMBER`  | Sale             | Tawarkan nomor baru, data tetap                 | Manual               |
| `VALIDATION_ERROR`  | Command          | Tampilkan field bermasalah, simpan di konflik   | Manual               |
| `PRINTER_NOT_FOUND` | Cetak            | Tawarkan pilih printer / cetak HTML             | Manual               |
| `PRINTER_PAPER_OUT` | Cetak            | Instruksi isi kertas, cetak ulang               | Manual               |
| `STORAGE_FULL`      | Lokal            | Peringatan keras, tawarkan ekspor & hapus arsip | Manual               |
| `PROVIDER_TIMEOUT`  | QRIS dinamis     | Status "tidak diketahui", cek ulang             | Otomatis + manual    |
| `SHIFT_CLOSED`      | Refund           | Tawarkan refund tercatat sebagai kewajiban      | Manual               |
| `RATE_LIMITED`      | Auth/pairing     | Pesan tunggu + countdown                        | Otomatis             |

Prinsip: error yang menghalangi penjualan harus punya jalan keluar offline. Error yang menghalangi sinkronisasi harus terlihat, tidak boleh silent.

## 8. Kasus tepi penting

1. **Dua tab browser terbuka** → Web Locks API memilih satu tab sebagai writer; tab lain read-only dengan banner "Aplikasi terbuka di tab lain". Mencegah korupsi SQLite OPFS.
2. **Printer kehabisan kertas di tengah struk** → transaksi tetap sukses; cetak ulang menghasilkan struk penuh.
3. **Harga berubah di device lain saat item ada di keranjang** → keranjang memakai snapshot; tidak berubah.
4. **Refund setelah shift tutup** → tercatat sebagai kewajiban, dibayar dari shift berikutnya; laporan menandai.
5. **QRIS dinamis paid tapi webhook terlambat** → polling 30 detik; jika tetap tidak ada, kasir bisa konfirmasi manual dengan referensi (audit).
6. **Device clock salah 2 jam** → peringatan saat sync; tanggal laporan memakai tanggal bisnis yang bisa dikoreksi admin; urutan tetap pakai `seq`.
7. **Stok minus karena dua kasir offline menjual item sama** → diterima; laporan stok minus; opname menyelesaikan.
8. **Sync gagal permanen karena produk dihapus** → transaksi tetap disimpan dengan snapshot nama/harga; tidak butuh produk hidup.
9. **Impor CSV dengan barcode duplikat** → baris ditolak, laporan per baris; baris valid tetap masuk.
10. **Penyimpanan browser penuh** → penjualan diblokir dengan dialog ekspor/hapus arsip sebelum data lama dibuang.
11. **Nomor struk bentrok setelah restore backup** → server menolak, client menawarkan nomor baru; transaksi tidak hilang.
12. **Refund melebihi qty** → ditolak dengan sisa qty yang bisa direfund.
13. **Payment split: non-tunai melebihi total** → tidak diizinkan; hanya tunai yang boleh lebih (kembalian).
14. **Kasir lupa tutup shift, shift dibuka di device sama** → tawarkan resume shift aktif, bukan membuat baru.

## 9. Skenario penerimaan (ringkas)

| ID    | Skenario                                           | Hasil yang diharapkan                                            |
| ----- | -------------------------------------------------- | ---------------------------------------------------------------- |
| AT-01 | Jual 2 item tunai saat offline                     | Order `completed`, struk tercetak, outbox 1, sinkron saat online |
| AT-02 | Scan produk sama 3×                                | Satu baris qty 3                                                 |
| AT-03 | Diskon 50% oleh kasir                              | PIN owner diminta; batal jika ditolak                            |
| AT-04 | Split tunai 50rb + QRIS 20rb untuk total 65rb      | Kembalian 5rb, dua payment `paid`                                |
| AT-05 | Refund 1 dari 2 item                               | Stok +1, refund tercatat, total refund benar                     |
| AT-06 | Tutup shift dengan selisih                         | Wajib catatan; rekap menampilkan selisih                         |
| AT-07 | Dua device jual item stok 1 saat offline           | Keduanya tersimpan; stok akhir −1; laporan menandai              |
| AT-08 | Edit harga di device A, device B simpan versi lama | Device B menerima konflik + diff                                 |
| AT-09 | Cabut device saat ada 3 transaksi pending          | Sync ditolak; ekspor data tersedia                               |
| AT-10 | Printer dicabut saat cetak                         | Transaksi sukses; opsi cetak ulang/HTML                          |
| AT-11 | Restore backup lalu sync                           | Tidak ada duplikasi (idempotency)                                |
| AT-12 | Laporan 30 hari dengan 50 ribu transaksi           | Tampil < 2 detik, ekspor CSV benar                               |
