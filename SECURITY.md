# Kebijakan keamanan

## Versi yang didukung

Perbaikan keamanan diberikan untuk versi mayor terbaru (saat ini 1.x).

## Melaporkan kerentanan

Jangan buka issue publik untuk kerentanan keamanan. Gunakan **GitHub Security
Advisory** (tab Security → Report a vulnerability) pada repositori ini.

Sertakan:

- versi/commit,
- langkah reproduksi,
- dampak yang mungkin,
- saran perbaikan bila ada.

Kami akan mengonfirmasi laporan dan memberi kabar sebelum detail dipublikasikan.

## Panduan singkat operator

- Jangan commit `.env`, keystore, atau database lokal.
- Pakai `BETTER_AUTH_SECRET` acak minimal 32 karakter; password owner kuat.
- Jangan ekspos PostgreSQL/API langsung ke internet; gunakan Caddy + HTTPS atau
  Cloudflare Tunnel.
- Backup rutin dan uji restore (`docs/backup.md`).
- Lihat kontrol keamanan di `docs/security.md` dan `docs/troubleshooting.md`.
