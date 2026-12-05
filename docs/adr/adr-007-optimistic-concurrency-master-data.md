# ADR-007: Optimistic concurrency untuk master data

- Status: Accepted
- Tanggal: 5 Desember 2026

## Konteks

Keputusan ini diambil saat fase perencanaan F0. Ringkasan lengkap ada di [architecture.md](../architecture.md) §13.

## Keputusan

Update produk, kategori, outlet, dan pengguna mengirim `base_version`; server menolak bila versi sudah berubah.

## Alternatif

Last-write-wins berdasarkan timestamp.

## Alasan

Mencegah kehilangan edit tanpa membangun UI konflik yang rumit.

## Konsekuensi

Client harus menampilkan konflik dan meminta pengguna memilih atau menggabungkan perubahan. Perlu test untuk dua editor bersamaan.
