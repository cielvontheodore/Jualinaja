# Deploy VPS dari nol

Target: satu VPS kecil (2 vCPU / 2 GB RAM) untuk toko klien, HTTPS otomatis,
selesai < 30 menit.

## Prasyarat

- VPS Ubuntu 24.04 LTS dengan akses SSH.
- Domain/subdomain, misalnya `pos.tokoanda.id`, dengan DNS A record ke IP VPS.
- Port 22, 80, 443 terbuka di firewall VPS.

## Langkah

1. **Install Docker + Compose plugin**

   ```bash
   sudo apt update
   sudo apt install -y git docker.io docker-compose-v2
   sudo usermod -aG docker "$USER"
   # logout/login ulang SSH agar grup docker aktif
   ```

2. **Ambil kode dan buat `.env`**

   ```bash
   git clone <url-repo> jualinaja
   cd jualinaja
   cat > .env <<EOF
   POSTGRES_PASSWORD=$(openssl rand -hex 24)
   BETTER_AUTH_SECRET=$(openssl rand -hex 32)
   DOMAIN=pos.tokoanda.id
   EOF
   chmod 600 .env
   ```

3. **Aktifkan HTTPS publik**

   Caddyfile bawaan memakai `tls internal` (untuk LAN). Untuk VPS dengan domain
   publik, hapus baris itu agar Caddy memakai Let's Encrypt otomatis:

   ```bash
   sed -i '/tls internal/d' infra/Caddyfile
   ```

4. **Jalankan stack**

   ```bash
   docker compose --env-file .env -f infra/compose.prod.yaml up -d --build
   ```

   Catatan: `--env-file .env` wajib karena Compose dengan `-f infra/...`
   membaca `.env` dari folder `infra/` bila flag itu tidak diberikan.

5. **Verifikasi**

   ```bash
   curl -fsS https://pos.tokoanda.id/health/ready
   # {"status":"ok","checks":{"api":"ok","database":"ok"},...}
   ```

6. **Buka aplikasi**
   - Buka `https://pos.tokoanda.id`.
   - Daftar owner di `/sinkronisasi`, isi bisnis/outlet.
   - Pairing desktop kasir dan iPhone owner.

7. **Backup**

   Ikuti `docs/backup.md`; jadwalkan cron harian dan salin dump ke luar VPS.

## Update aplikasi

```bash
cd jualinaja
# backup dulu (lihat docs/backup.md)
git pull
docker compose --env-file .env -f infra/compose.prod.yaml up -d --build
curl -fsS https://pos.tokoanda.id/health/ready
```

## Firewall

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

Postgres tidak diekspos ke host; hanya API dan Caddy yang berjalan di jaringan
Compose.

## Cek cepat < 30 menit

- [ ] DNS mengarah ke IP VPS
- [ ] `docker compose ... up -d --build` sukses
- [ ] `/health/ready` OK via HTTPS
- [ ] Login owner + onboarding
- [ ] Pairing desktop/iPhone
- [ ] Backup pertama tersimpan di luar VPS
