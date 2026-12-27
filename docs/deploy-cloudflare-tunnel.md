# Deploy Cloudflare Tunnel (tanpa buka port router)

Cocok untuk laptop/mini PC di belakang router/CGNAT. Cloudflare menangani TLS
dan DNS; laptop hanya membuka koneksi keluar.

## Prasyarat

- Domain dengan nameserver di Cloudflare.
- Akun Cloudflare (free plan cukup).
- Docker + Docker Compose di laptop/mini PC.
- Laptop selalu nyala saat toko buka.

## 1. Buat tunnel di dashboard Cloudflare

1. Buka **Zero Trust → Networks → Tunnels → Create a tunnel**.
2. Pilih **Cloudflared**, beri nama misalnya `jualinaja-toko`.
3. Pilih OS Docker/Linux dan salin **token**.
4. Di tab **Public Hostname**, tambahkan:
   - Subdomain: `pos`
   - Domain: domain Anda (mis. `tokoanda.id`)
   - Service type: `HTTP`
   - URL: `web:80` (nama service Caddy di compose tunnel)

Catat token di `.env` laptop, jangan di-commit.

## 2. Konfigurasi `.env`

Di root repo:

```bash
cat > .env <<EOF
POSTGRES_PASSWORD=$(openssl rand -hex 24)
BETTER_AUTH_SECRET=$(openssl rand -hex 32)
DOMAIN=pos.tokoanda.id
CLOUDFLARE_TUNNEL_TOKEN=token-dari-cloudflare
EOF
chmod 600 .env
```

## 3. Jalankan

```bash
docker compose -f infra/compose.tunnel.yaml up -d --build
```

Tidak ada port yang dipublikasikan ke host/router: Postgres, API, dan Caddy
hanya di jaringan internal Docker; `cloudflared` menghubungi Cloudflare.

## 4. Verifikasi

```bash
curl -fsS https://pos.tokoanda.id/health/ready
curl -fsS https://pos.tokoanda.id/health/metrics
```

Buka `https://pos.tokoanda.id` di iPhone/desktop, daftar owner, pairing, uji
transaksi dan sync. Cek SSE di `/sinkronisasi` tetap terhubung.

## Catatan Cloudflare

- Matikan fitur yang mengubah HTML/JS untuk hostname ini (Rocket Loader,
  Email Obfuscation, Auto Minify lama) supaya CSP/PWA tidak rusak.
- Jangan mengaktifkan cache untuk `/v1/*`; API mengirim `no-cache`/SSE dan
  Caddy meneruskan streaming (`flush_interval -1`).
- Caddy tunnel meneruskan `CF-Connecting-IP` ke `X-Forwarded-For` sehingga rate
  limit API memakai IP klien asli.
- Jika terjadi 502, cek `docker compose -f infra/compose.tunnel.yaml logs web
  cloudflared api`.
- Backup ikuti `docs/backup.md`; jalankan dari service `postgres`:

  ```bash
  docker compose -f infra/compose.tunnel.yaml exec -T postgres \
    pg_dump -U jualinaja -Fc jualinaja > backup-$(date +%F).dump
  ```

## Update

```bash
git pull
docker compose -f infra/compose.tunnel.yaml up -d --build
curl -fsS https://pos.tokoanda.id/health/ready
```
