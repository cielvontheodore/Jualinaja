# Kontribusi

Terima kasih sudah mau membantu Jualinaja. Panduan ini singkat; detail arsitektur ada di [docs/architecture.md](./docs/architecture.md).

## Menyiapkan lingkungan

Prasyarat: Node 24+, pnpm 10+, Docker.

```bash
pnpm install
pnpm infra:up
pnpm dev
```

Baca [AGENTS.md](./AGENTS.md) sebelum mengubah kode. Batas paket dan aturan domain di sana berlaku untuk semua kontributor.

## Alur kerja

1. Buat branch dari `main`: `feat/…`, `fix/…`, atau `docs/…`.
2. Jaga perubahan tetap kecil dan fokus pada satu hal.
3. Jalankan `pnpm lint`, `pnpm typecheck`, dan `pnpm test` sebelum membuka PR.
4. Tulis pesan commit dalam bentuk imperatif, contoh `feat(pos): tambah pencarian barcode`.
5. Buka PR dengan menjelaskan masalah, pendekatan, dan cara mengujinya.

## Aturan yang tidak boleh dilanggar

- Uang selalu integer rupiah; tidak ada `float` di jalur uang.
- Persentase dalam basis point.
- Transaksi append-only; stok hanya lewat `stock_movements`.
- Jangan mengubah urutan perhitungan di `docs/functionalities.md` §2.2 tanpa memperbarui test dan dokumen.
- Jangan menambah dependensi tanpa alasan dan tanpa memeriksa lisensi (MIT/Apache-2.0/BSD/ISC).
- Jangan commit secret, file `.env`, database lokal, atau build output.

## Lisensi kontribusi

Dengan mengirim kontribusi, kamu setuju kontribusi tersebut dilisensikan di bawah AGPL-3.0-or-later, sama seperti proyek ini.
