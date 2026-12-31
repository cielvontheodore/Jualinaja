# Deploy Cloudflare Tunnel (tanpa buka port router)

Cocok untuk laptop/mini PC di belakang router/CGNAT. Cloudflare menangani TLS
dan DNS; laptop hanya membuka koneksi keluar. Semua service berjalan di Docker,
jadi panduan ini berlaku untuk **Linux** dan **Windows (Docker Desktop)**.

> **Penting:** jalankan semua perintah `docker compose` dari **root repo**
> dengan `--env-file .env`, karena Compose mencari `.env` di folder
> `infra/` bila `-f infra/...` dipakai tanpa flag itu.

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
4. Clone/download repo, lalu buka PowerShell di folder root repo.
5. Tidak perlu aturan inbound Windows Firewall: tidak ada port yang dibuka ke
   host; container hanya membuka koneksi keluar ke Cloudflare.

## 1. Buat tunnel di dashboard Cloudflare

1. Buka **Networking → Tunnels → Create a tunnel** (atau Zero Trust →
   Networks → Tunnels).
2. Pilih **Cloudflared**, beri nama misalnya `jualinaja-toko`.
3. Pilih environment **Docker** (ini hanya mengubah instruksi instalasi;
   tokennya sama).
4. Salin **token** yang muncul. Jangan jalankan perintah `docker run ...` dari
   dashboard — kita memakai Docker Compose repo ini.
5. Setelah tunnel dibuat, buka halaman tunnel → **Add route**.
6. Pilih **Published application** (bukan _Private hostname_, _Private CIDR_,
   atau _Workers VPC_).
7. Isi **Add published application**:
   - **Subdomain:** `kasir` (boleh nama lain, mis. `pos`)
   - **Domain:** `surgabaju.com` (domain yang aktif di Cloudflare)
   - **Path:** kosongkan
   - **Service URL:** `http://web:80`
     - Ganti placeholder `https://localhost:8080`.
     - `web` adalah nama service Caddy di `infra/compose.tunnel.yaml`; port 80
       adalah HTTP internal Caddy (TLS diurus Cloudflare).
   - **Additional application settings:** biarkan default.
8. Klik **Add route**.

Kalau domain belum muncul di pilihan Domain, tambahkan dulu domain itu ke
Cloudflare dan arahkan nameserver-nya.

## 2. Konfigurasi `.env`

File `.env` ada di **root repo** (sejajar `package.json`). Contoh tersedia di
`.env.example`. Isinya 4 variabel:

```env
POSTGRES_PASSWORD=...
BETTER_AUTH_SECRET=...
DOMAIN=kasir.surgabaju.com
CLOUDFLARE_TUNNEL_TOKEN=...
```

`DOMAIN` harus hostname publik lengkap (termasuk subdomain).

### Linux

```bash
cd /path/ke/jualinaja

cat > .env <<EOF
POSTGRES_PASSWORD=$(openssl rand -hex 24)
BETTER_AUTH_SECRET=$(openssl rand -hex 32)
DOMAIN=kasir.surgabaju.com
CLOUDFLARE_TUNNEL_TOKEN=PASTE_TOKEN_CLOUDFLARE_DI_SINI
EOF
chmod 600 .env

# cek tanpa menampilkan rahasia
sed -E 's/=.*/=<redacted>/' .env
```

Harus muncul 4 baris: `POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET`, `DOMAIN`,
`CLOUDFLARE_TUNNEL_TOKEN`.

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
DOMAIN=kasir.surgabaju.com
CLOUDFLARE_TUNNEL_TOKEN=PASTE_TOKEN_CLOUDFLARE_DI_SINI
"@.Trim() -replace "`r`n", "`n" | Set-Content -Encoding ascii -NoNewline .env

Get-Content .env | ForEach-Object { ($_ -split '=', 2)[0] }
```

Jangan pakai Notepad untuk menyimpan `.env` bila ragu soal encoding; PowerShell
di atas menulis ASCII tanpa BOM.

## 3. Jalankan stack

Dari root repo, Linux atau Windows:

```bash
docker compose --env-file .env -f infra/compose.tunnel.yaml up -d --build
```

Stack menyalakan **4 container**:

| Service       | Fungsi                                         |
| ------------- | ---------------------------------------------- |
| `postgres`    | Database PostgreSQL                            |
| `api`         | API Fastify                                    |
| `web`         | Caddy: sajikan app + proxy `/v1` dan `/health` |
| `cloudflared` | Connector tunnel ke Cloudflare                 |

Cek:

```bash
docker compose --env-file .env -f infra/compose.tunnel.yaml ps
```

Harusnya 4 service `Up`. Tidak ada port yang dipublikasikan ke host/router.

Catatan: route `http://web:80` hanya berfungsi kalau `cloudflared` dijalankan
dari compose ini (satu network dengan `web`). Kalau sebelumnya pernah
menjalankan `docker run cloudflare/cloudflared ...` dari dashboard, hentikan
container terpisah itu agar replica tidak dobel.

## 4. Verifikasi

### Linux

```bash
curl -fsS https://kasir.surgabaju.com/health/ready
curl -fsS https://kasir.surgabaju.com/health/metrics
dig +short kasir.surgabaju.com
```

### Windows (PowerShell)

```powershell
Invoke-RestMethod https://kasir.surgabaju.com/health/ready
Invoke-RestMethod https://kasir.surgabaju.com/health/metrics
```

Respons sehat:

```json
{ "status": "ok", "checks": { "api": "ok", "database": "ok" }, "latencyMs": 2 }
```

Buka `https://kasir.surgabaju.com` di iPhone/desktop, daftar owner, pairing, uji
transaksi dan sync. Cek SSE di `/sinkronisasi` tetap terhubung.

## Troubleshooting

- **Compose bilang variable belum di-set / `.env` seperti kosong**
  - Pastikan `.env` ada di root repo dan perintah memakai `--env-file .env`.
  - Cek nama variabel: `POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET`, `DOMAIN`,
    `CLOUDFLARE_TUNNEL_TOKEN`.
- **Cloudflare `Routes 0`**
  - Belum ada Published application; ulangi langkah Add route.
- **502 / hostname tidak bisa dibuka**
  - Pastikan Service URL route = `http://web:80`.
  - Pastikan 4 container jalan dengan compose yang sama.
  - Cek log:

    ```bash
    docker compose --env-file .env -f infra/compose.tunnel.yaml logs web cloudflared api
    ```

- **Domain tidak ada di dropdown Cloudflare**
  - Tambahkan domain ke Cloudflare dan arahkan nameserver dulu.

## Catatan Cloudflare

- Matikan fitur yang mengubah HTML/JS untuk hostname ini (Rocket Loader,
  Email Obfuscation, Auto Minify lama) supaya CSP/PWA tidak rusak.
- Jangan mengaktifkan cache untuk `/v1/*`; API mengirim `no-cache`/SSE dan
  Caddy meneruskan streaming (`flush_interval -1`).
- Caddy tunnel meneruskan `CF-Connecting-IP` ke `X-Forwarded-For` sehingga rate
  limit API memakai IP klien asli.

## Backup

Ikuti `docs/backup.md`; jalankan dari service `postgres`:

```bash
# Linux / WSL / Git Bash
docker compose --env-file .env -f infra/compose.tunnel.yaml exec -T postgres \
  pg_dump -U jualinaja -Fc jualinaja > backup-$(date +%F).dump
```

```powershell
# Windows PowerShell (pakai cmd agar output biner tidak rusak)
$file = "backup-$(Get-Date -Format yyyy-MM-dd).dump"
cmd /c "docker compose --env-file .env -f infra/compose.tunnel.yaml exec -T postgres pg_dump -U jualinaja -Fc jualinaja > $file"
```

## Update

Linux:

```bash
git pull
docker compose --env-file .env -f infra/compose.tunnel.yaml up -d --build
curl -fsS https://kasir.surgabaju.com/health/ready
```

Windows (PowerShell):

```powershell
git pull
docker compose --env-file .env -f infra/compose.tunnel.yaml up -d --build
Invoke-RestMethod https://kasir.surgabaju.com/health/ready
```

## Tips Windows untuk laptop toko

- Set **Power & sleep** → saat plugged in, Sleep = Never.
- Matikan fast startup bila Docker Desktop kadang tidak auto-start setelah
  shutdown penuh, atau pastikan Docker Desktop ada di Startup apps.
- Jangan menutup Docker Desktop selama toko buka.
