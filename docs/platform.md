# Desktop & mobile

Jualinaja memakai satu basis kode web untuk tiga shell:

| Shell       | Teknologi                 | Database lokal                                  |
| ----------- | ------------------------- | ----------------------------------------------- |
| Web/PWA     | Vite + sqlite-wasm + OPFS | OPFS (worker)                                   |
| Desktop     | Tauri 2 (WebKit/WebView2) | SQLite native via `tauri-plugin-sql`            |
| Android/iOS | Capacitor 8               | SQLite native via `@capacitor-community/sqlite` |

Pemilihan driver ada di `apps/app/src/db.ts`. Driver native hanya diimpor saat
shell terdeteksi, sehingga bundel web tetap memakai OPFS.

## Perintah

```bash
# dari root
pnpm --filter @jualinaja/app desktop:dev      # Tauri dev + Vite
pnpm --filter @jualinaja/app desktop:build    # bundel .deb/.rpm/.AppImage (Linux)
pnpm --filter @jualinaja/app mobile:sync      # build web lalu cap sync
pnpm --filter @jualinaja/app mobile:android   # sync + buka Android Studio
pnpm --filter @jualinaja/app cap open ios     # butuh macOS + Xcode
```

Untuk build APK tanpa Android Studio:

```bash
cd apps/app
pnpm build
pnpm exec cap sync android
cd android
JAVA_HOME=/usr/lib/jvm/java-21-openjdk ANDROID_HOME="$HOME/Android/Sdk" ./gradlew assembleDebug
# hasil: android/app/build/outputs/apk/debug/app-debug.apk
```

## Prasyarat

**Desktop Linux (Arch)**

```bash
sudo pacman -S webkit2gtk-4.1 base-devel curl wget file openssl \
  libappindicator-gtk3 librsvg
```

**Desktop Windows/macOS**: ikuti prasyarat Tauri 2 (WebView2 di Windows, Xcode
Command Line Tools di macOS).

**Android**: JDK 21, Android SDK platform + build-tools, `ANDROID_HOME` di-set.
Capacitor 8 membutuhkan Java 21; JDK 17 akan gagal dengan
`invalid source release: 21`.

**iOS**: macOS, Xcode, dan Swift Package Manager (Capacitor 8 memakai SPM).

## Data & sinkronisasi

- Desktop menyimpan `jualinaja.db` di direktori data aplikasi Tauri.
- Android/iOS menyimpan database `jualinaja` di direktori database aplikasi.
- Migrasi dan seed berjalan otomatis saat database pertama dibuka; migrasi
  idempotent sehingga aman setelah update aplikasi.
- URL server sinkronisasi diatur per perangkat di `/sinkronisasi`. Aplikasi
  native tidak memakai proxy Vite, jadi isi URL penuh, misalnya
  `https://pos.contoh.id`.
- Android memblokir HTTP cleartext. Gunakan HTTPS, termasuk untuk server LAN
  (Caddy di compose produksi sudah menyediakan TLS).

## Printer

- Web: HTML, WebUSB, dan Web Serial.
- Desktop: dua jalur native.
  - **USB langsung**: pilih _USB langsung (desktop)_ di `/pengaturan`, klik
    **Cari ulang**, lalu pilih printer. Driver memakai libusb (dibundel lewat
    crate `rusb`), jadi tidak perlu driver printer khusus.
  - **Jaringan/LAN**: isi IP dan port (biasanya 9100), lalu cetak tes.
- Android/iOS: **belum ada transport native** untuk printer thermal. WebUSB dan
  Web Serial tidak tersedia di WebView. BLE/USB Android adalah pekerjaan
  lanjutan F7; untuk saat ini gunakan mode HTML bila perangkat mendukung dialog
  cetak.

### Izin USB desktop

- **Linux**: aplikasi butuh akses ke device USB. Buat aturan udev, misalnya
  `/etc/udev/rules.d/99-jualinaja-printer.rules`:

  ```udev
  SUBSYSTEM=="usb", ATTR{idVendor}=="04b8", ATTR{idProduct}=="0202", MODE="0666"
  ```

  Ganti VID/PID sesuai printer (lihat output _Cari ulang_), lalu jalankan
  `sudo udevadm control --reload-rules && sudo udevadm trigger`, cabut-pasang
  printer, dan buka ulang aplikasi.
- **Windows**: printer harus memakai driver **WinUSB**. Jika belum, gunakan
  Zadig untuk mengganti driver ke WinUSB.
- **macOS**: tidak perlu driver tambahan; berikan izin Input Monitoring/USB bila
  diminta.

## Kamera

Pemindai barcode memakai `getUserMedia`.

- Android: izin `CAMERA` sudah dideklarasikan di `AndroidManifest.xml`; pengguna
  tetap harus menyetujui izin saat pertama dipakai.
- iOS: `NSCameraUsageDescription` sudah ada di `Info.plist`.
- Desktop Linux: bergantung pada WebKitGTK dan portal kamera; belum diuji di
  perangkat nyata.

## Patch Android SQLite

`patches/@capacitor-community__sqlite@8.1.1.patch` memperbaiki bug di
`Database.selectSQL()`: plugin memakai `getColumnIndex(getColumnName(i))`,
yang mengembalikan `-1` untuk kolom ekspresi tanpa alias. Akibatnya query
Drizzle dengan subquery/agregat gagal di Android dengan
`Couldn't read row 0 column -1`.

Patch memakai indeks kolom `i` secara langsung. Patch diterapkan otomatis oleh
pnpm saat `pnpm install`; setelah mengubah patch, jalankan:

```bash
pnpm install
cd apps/app
pnpm exec cap sync android
cd android
JAVA_HOME=/usr/lib/jvm/java-21-openjdk \
ANDROID_HOME="$HOME/Android/Sdk" \
./gradlew clean assembleDebug
```

`cap sync` penting karena `capacitor.settings.gradle` harus menunjuk ke paket
yang sudah dipatch.

## Sync native lewat tunnel

API mengizinkan CORS untuk origin native (`https://localhost` Android,
`capacitor://localhost` iOS, `tauri://localhost`, `http://tauri.localhost`,
serta `http://localhost:5173` untuk pengembangan). Origin tambahan bisa diisi
lewat `APP_ORIGIN` atau daftar dipisah koma di `CORS_ORIGINS`. Route SSE
`/v1/sync/stream` menulis header CORS sendiri karena memakai `reply.hijack()`.

Untuk uji cepat tanpa VPS:

```bash
cloudflared tunnel --url http://localhost:3000
# URL sementara: https://<acak>.trycloudflare.com

DATABASE_URL=postgres://jualinaja:jualinaja@localhost:5432/jualinaja \
BETTER_AUTH_SECRET=... \
BETTER_AUTH_URL=https://<acak>.trycloudflare.com \
APP_ORIGIN=https://localhost \
CORS_ORIGINS=https://<acak>.trycloudflare.com \
pnpm --filter @jualinaja/api start
```

Di aplikasi Android, isi URL tunnel pada `/sinkronisasi`, daftar owner, lalu
pairing perangkat. URL Quick Tunnel berubah tiap tunnel dijalankan ulang, jadi
hanya untuk pengujian.

## PWA web (iPhone owner / desktop)

Web build menghasilkan PWA:

- `public/manifest.webmanifest`, ikon 192/512, dan `apple-touch-icon.png`.
- `public/sw.js` diisi daftar precache oleh plugin Vite saat build, sehingga
  seluruh asset (JS, CSS, font, WASM SQLite) tersedia offline.
- Service worker hanya didaftarkan di web (tidak di APK/Tauri) dan memakai
  network-first untuk navigasi + cache-first untuk asset.
- Di iPhone: buka Safari → **Add to Home Screen**.

Untuk pengujian lokal satu origin (app + proxy `/v1` + COOP/COEP):

```bash
pnpm build
pnpm --filter @jualinaja/app preview --host 0.0.0.0 --port 4173
cloudflared tunnel --url http://localhost:4173
```

Buka URL tunnel dari iPhone; pada `/sinkronisasi` kosongkan alamat server
(same-origin). Deploy produksi memakai Caddy compose (`docs/deploy.md`) yang
sudah menyajikan app + `/v1` dengan header COOP/COEP.

Catatan iOS:

- OPFS SQLite membutuhkan HTTPS + COOP/COEP; jika OPFS tidak tersedia app
  memakai database in-memory (data hilang saat reload) dan menampilkan warning
  di console.
- Safari tidak mendukung WebUSB/Web Serial; cetak thermal tetap dari desktop.
- Sync hanya berjalan saat PWA terbuka/foreground.

## Release APK

Konfigurasi signing membaca `apps/app/android/keystore.properties` (tidak
di-commit). Salin dari `keystore.properties.example`, buat keystore sekali:

```bash
keytool -genkeypair -v -keystore ~/.config/jualinaja/release.jks \
  -alias jualinaja -keyalg RSA -keysize 2048 -validity 10000
```

Lalu build:

```bash
pnpm --filter @jualinaja/app build
cd apps/app
pnpm exec cap sync android
cd android
JAVA_HOME=/usr/lib/jvm/java-21-openjdk \
ANDROID_HOME="$HOME/Android/Sdk" \
./gradlew clean assembleRelease
```

Hasil:

```text
apps/app/android/app/build/outputs/apk/release/app-release.apk
```

Simpan keystore dan password-nya baik-baik: update berikutnya harus memakai
key yang sama. APK debug dan release punya signature berbeda, jadi pengguna
debug harus uninstall sekali sebelum pindah ke release (data lokal hilang).

## Batasan F7 saat ini

- Auto-update Tauri belum diaktifkan (butuh kunci signing dan hosting update).
- Token perangkat masih di `localStorage`; keychain/Android Keystore belum.
- Printer BLE Android dan iOS belum diimplementasikan.
- Printer USB desktop sudah ada, tetapi belum diuji pada perangkat nyata di mesin
  pengembangan ini.
- Build iOS belum diverifikasi (butuh macOS).
- Single instance dan file locking native belum diuji.
- Build release APK memakai keystore lokal; CI rilis otomatis/bertanda tangan
  belum ada.
- BLE Android, auto-update, keychain/Keystore, dan iOS native ditunda.

Item di atas dilacak di `docs/implementation-plan.md` bagian F7.
