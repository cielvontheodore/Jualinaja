# Deploy laptop / LAN

Panduan singkat menjalankan Jualinaja di laptop sebagai server toko. Untuk VPS dengan domain publik, lihat [deploy-vps.md](./deploy-vps.md).

## Prasyarat

- Docker + Docker Compose
- Laptop selalu menyala saat jam operasional
- Backup rutin volume Postgres ke disk eksternal

## Konfigurasi

Buat file `.env` di root repo:

```bash
POSTGRES_PASSWORD=ganti-password-kuat
BETTER_AUTH_SECRET=string-acak-minimal-32-karakter
DOMAIN=jualinaja.local
```

`DOMAIN` dipakai untuk HTTPS lokal. Untuk akses dari HP/tablet, arahkan domain itu ke IP laptop lewat router/hosts, atau gunakan IP dengan catatan sertifikat.

## Jalankan

```bash
docker compose --env-file .env -f infra/compose.prod.yaml up -d --build
```

- App: `https://jualinaja.local`
- API health: `https://jualinaja.local/health/ready`

Caddy memakai **internal CA**, jadi setiap perangkat perlu mempercayai sertifikat Caddy sekali. Ambil root certificate:

```bash
docker compose --env-file .env -f infra/compose.prod.yaml exec web cat /data/caddy/pki/authorities/local/root.crt > caddy-root.crt
```

Pasang `caddy-root.crt` di perangkat yang akan membuka app.

## Setelah pertama dibuka

1. Daftar owner (email + password).
2. Isi bisnis dan outlet.
3. Aktifkan perangkat laptop.
4. Buat kode pairing untuk HP/tablet kasir.
5. Tambah produk dan uji transaksi.

## Catatan penting

- COOP/COEP wajib agar SQLite OPFS berjalan. Caddyfile sudah mengaturnya.
- SSE sync memakai `flush_interval -1` supaya tidak dibuffer.
- Untuk domain publik, hapus `tls internal` dari `infra/Caddyfile` agar Caddy memakai Let's Encrypt.
- Jangan buka port Postgres ke internet.
- Tanpa buka port router: pakai [deploy-cloudflare-tunnel.md](./deploy-cloudflare-tunnel.md).
- Backup & restore drill: lihat [backup.md](./backup.md).
- Backup:

```bash
docker compose --env-file .env -f infra/compose.prod.yaml exec postgres \
  pg_dump -U jualinaja jualinaja > backup-$(date +%F).sql
```

- Restore:

```bash
cat backup-2026-01-01.sql | docker compose --env-file .env -f infra/compose.prod.yaml exec -T postgres \
  psql -U jualinaja jualinaja
```
