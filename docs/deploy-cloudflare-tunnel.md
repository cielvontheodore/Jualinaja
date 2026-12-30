# Deploy Cloudflare Tunnel (tanpa buka port router)

Cocok untuk laptop/mini PC di belakang router/CGNAT. Cloudflare menangani TLS
dan DNS; laptop hanya membuka koneksi keluar. Semua service berjalan di Docker,
jadi panduan ini berlaku untuk **Linux** dan **Windows (Docker Desktop)**.

## Prasyarat

- Domain dengan nameserver di Cloudflare.
- Akun Cloudflare (free plan cukup).
- Docker + Docker Compose di laptop/mini PC.
  - Linux: Docker Engine + plugin `docker-compose-v2`.
  - Windows: Docker Desktop dengan backend WSL2.
- Laptop selalu nyala saat toko buka.

## Windows (Docker Desktop)

1. Install Docker Desktop, aktifkan **Use WSL 2 based engine**.
2. Settings → General → centang **Start Docker Desktop when you sign in**.
3. Pastikan `docker compose version` jalan di PowerShell.
4. Clone/download repo, lalu buka PowerShell di folder repo.
5. Tidak perlu aturan inbound Windows Firewall: tidak ada port yang dibuka ke
   host; container hanya membuka koneksi keluar ke Cloudflare.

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

### Linux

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

### Windows (PowerShell)

Di root repo:

```powershell
function New-RandomHex([int]$Bytes) {
  $buffer = New-Object byte[] $Bytes
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($buffer)
  $rng.Dispose()
  ($buffer | ForEach-Object { $_.ToString('x2') }) -join ''
}

@"
POSTGRES_PASSWORD=$(New-RandomHex 24)
BETTER_AUTH_SECRET=$(New-RandomHex 32)
DOMAIN=pos.tokoanda.id
CLOUDFLARE_TUNNEL_TOKEN=token-dari-cloudflare
"@.Trim() -replace "`r`n", "`n" | Set-Content -Encoding ascii -NoNewline .env
```

Jangan pakai Notepad untuk menyimpan `.env` bila ragu soal encoding; PowerShell
di atas menulis ASCII tanpa BOM.

## 3. Jalankan

Linux dan Windows sama:

```bash
docker compose -f infra/compose.tunnel.yaml up -d --build
```

Tidak ada port yang dipublikasikan ke host/router: Postgres, API, dan Caddy
hanya di jaringan internal Docker; `cloudflared` menghubungi Cloudflare.
Di Windows, container akan ikut start otomatis setelah Docker Desktop jalan
(`restart: unless-stopped`).

## 4. Verifikasi

### Linux

```bash
curl -fsS https://pos.tokoanda.id/health/ready
curl -fsS https://pos.tokoanda.id/health/metrics
```

### Windows (PowerShell)

```powershell
Invoke-RestMethod https://pos.tokoanda.id/health/ready
Invoke-RestMethod https://pos.tokoanda.id/health/metrics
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
- Jika terjadi 502, cek log:
  - Linux: `docker compose -f infra/compose.tunnel.yaml logs web cloudflared api`
  - Windows: perintah yang sama di PowerShell.
- Backup ikuti `docs/backup.md`; jalankan dari service `postgres`:

  ```bash
  # Linux / WSL / Git Bash
  docker compose -f infra/compose.tunnel.yaml exec -T postgres \
    pg_dump -U jualinaja -Fc jualinaja > backup-$(date +%F).dump
  ```

  ```powershell
  # Windows PowerShell (pakai cmd agar output biner tidak rusak)
  $file = "backup-$(Get-Date -Format yyyy-MM-dd).dump"
  cmd /c "docker compose -f infra/compose.tunnel.yaml exec -T postgres pg_dump -U jualinaja -Fc jualinaja > $file"
  ```

## Update

Linux:

```bash
git pull
docker compose -f infra/compose.tunnel.yaml up -d --build
curl -fsS https://pos.tokoanda.id/health/ready
```

Windows (PowerShell):

```powershell
git pull
docker compose -f infra/compose.tunnel.yaml up -d --build
Invoke-RestMethod https://pos.tokoanda.id/health/ready
```

## Tips Windows untuk laptop toko

- Set **Power & sleep** → saat plugged in, Sleep = Never.
- Matikan fast startup bila Docker Desktop kadang tidak auto-start setelah
  shutdown penuh, atau pastikan Docker Desktop ada di Startup apps.
- Jangan menutup Docker Desktop selama toko buka.
