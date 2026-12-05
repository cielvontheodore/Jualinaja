# ADR-006: Append-only untuk transaksi

- Status: Accepted
- Tanggal: 5 Desember 2026

## Konteks

Keputusan ini diambil saat fase perencanaan F0. Ringkasan lengkap ada di [architecture.md](../architecture.md) §13.

## Keputusan

Order, pembayaran, refund, dan pergerakan stok tidak dihapus atau ditimpa. Koreksi dilakukan dengan dokumen baru yang merujuk dokumen asal.

## Alternatif

CRDT untuk semua tabel.

## Alasan

Sederhana, ramah audit, dan CRDT tidak diperlukan untuk penjualan.

## Konsekuensi

Laporan dan UI harus memahami void/refund. Koreksi master data tetap memakai update dengan versi.
