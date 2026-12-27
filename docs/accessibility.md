# Audit aksesibilitas & i18n

## Yang sudah

- `<html lang="id">`, viewport `viewport-fit=cover`, safe area iOS/Android.
- Skip link **“Lewati ke konten”** di app shell.
- Modal: `role="dialog"`, `aria-modal`, `aria-labelledby`, `aria-describedby`,
  focus trap Tab/Shift+Tab, fokus awal ke field pertama, Escape menutup,
  fokus dikembalikan ke pemicu setelah ditutup.
- Ring fokus global `:focus-visible` dengan warna aksen.
- `prefers-reduced-motion` mematikan animasi/transisi.
- Tombol ikon utama punya `aria-label`/`title` (tutup, hapus tier, ganti kasir,
  printer, dsb).
- Bahasa UI dan pesan error repository sudah distandarkan ke bahasa Indonesia.

## Belum / catatan

- Belum ada kerangka i18n penuh (string masih inline di komponen); siap
  diekstrak saat butuh bahasa kedua.
- Belum diuji dengan screen reader nyata (TalkBack/VoiceOver) dan kontras
  otomatis; perlu sesi uji manual di perangkat.
- Beberapa status toast memakai teks visual; `role="status"` sudah dipakai di
  sebagian tempat, perlu audit menyeluruh.
