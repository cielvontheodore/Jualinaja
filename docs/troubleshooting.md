# Troubleshooting

## Android: `Couldn't read row 0 column -1`

Bug plugin SQLite saat membaca kolom ekspresi tanpa alias. Pastikan:

```bash
pnpm install                 # menerapkan patches/@capacitor-community__sqlite@8.1.1.patch
cd apps/app
pnpm exec cap sync android   # settings.gradle harus menunjuk paket ber-patch
cd android
./gradlew clean assembleDebug
```

Detail: `docs/platform.md`.

## Android: APK tidak bisa di-update

APK debug dan release memakai signature berbeda. Uninstall dulu:

```bash
adb uninstall app.jualinaja.pos
adb install apps/app/android/app/build/outputs/apk/release/app-release.apk
```

Data lokal hilang saat uninstall; data server tetap ada dan akan di-bootstrap
saat pairing ulang.

## Sync gagal / CORS

- Cek `curl -fsS <server>/health/ready`.
- Web satu origin: kosongkan alamat server di `/sinkronisasi`.
- APK/Tauri: origin native (`https://localhost`) sudah diizinkan; jika server
  dipasang di origin lain, tambahkan ke `CORS_ORIGINS`.
- Tunnel ngrok free bisa memberi halaman warning; gunakan Cloudflare Tunnel
  atau domain HTTPS sendiri.
- Android memblokir HTTP cleartext; selalu pakai HTTPS.
- Lihat console browser (`chrome://inspect` untuk WebView) atau `adb logcat`.

## iPhone PWA

- Harus HTTPS + header COOP/COEP (`docs/platform.md`).
- Safari → **Add to Home Screen**.
- Jika console menunjukkan `OPFS unavailable`, app memakai database in-memory
  (data hilang saat reload). Periksa header COOP/COEP dan dukungan iOS.
- Sync hanya berjalan saat PWA terbuka/foreground; transaksi tetap jalan
  offline.

## Printer

- **Web**: Chrome/Edge untuk WebUSB/Web Serial; Firefox/Safari hanya mode HTML.
- **Desktop native USB**: Linux butuh aturan udev; Windows butuh driver WinUSB.
- **Jaringan**: IP printer + port 9100; pastikan satu jaringan.
- Reset konfigurasi printer dengan memilih ulang koneksi di `/pengaturan`.
- Hasil cetak 58 mm sudah diuji pada Caysn; 80 mm belum.

## Lupa PIN / data lokal rusak

- PIN demo awal: `1234`.
- Reset data web: DevTools → Application → Storage → Clear site data.
- Reset data Android: Settings → Apps → Jualinaja → Storage → Clear data.
- Sebelum reset, unduh backup di `/pengaturan` bila data belum tersinkron.

## Docker Compose menganggap `.env` kosong / variable belum di-set

Dengan `-f infra/compose.tunnel.yaml`, Compose mencari `.env` di folder `infra`,
bukan root repo. Jalankan dari root dengan flag:

```bash
docker compose --env-file .env -f infra/compose.tunnel.yaml up -d --build
```

Pastikan `.env` root berisi 4 variabel: `POSTGRES_PASSWORD`,
`BETTER_AUTH_SECRET`, `DOMAIN`, `CLOUDFLARE_TUNNEL_TOKEN` (lihat
`.env.example`). Cek nama saja tanpa menampilkan nilai:

```bash
sed -E 's/=.*/=<redacted>/' .env
```

## Log

```bash
# API / database produksi
docker compose --env-file .env -f infra/compose.prod.yaml logs -f api postgres

# Android
adb logcat | grep -iE "sqlite|capacitor|jualinaja"
```

Lihat juga `docs/security.md`, `docs/backup.md`, `docs/platform.md`,
`docs/deploy.md`.
