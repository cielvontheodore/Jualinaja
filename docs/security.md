# Keamanan & hardening

Ringkasan kontrol keamanan API/web dan hasil audit F8.

## Otorisasi

- Owner memakai sesi Better Auth (Bearer token).
- Perangkat memakai device token acak ber-hash; token hanya valid untuk satu
  bisnis/outlet dan bisa dicabut owner.
- Semua route sync mengambil `businessId` dari token perangkat, bukan dari
  input user. `processSyncCommand` menolak envelope dengan bisnis/device lain
  dan memeriksa kepemilikan payload (`assertBusiness` / `assertOutlet`).
- Mutation ID unik global; jika ID milik bisnis lain, server menolak dengan
  `FORBIDDEN` tanpa mengembalikan data bisnis tersebut.
- Kode pairing 6 digit dibuat unik di antara pairing pending aktif dan
  berlaku 10 menit sekali pakai.
- Test otomatis: `apps/api/test/authz.test.ts` (katalog, device, pairing,
  push/pull/bootstrap, collision mutation ID lintas bisnis).

## Rate limit

In-memory fixed window per IP per route (cukup untuk satu instance API):

| Scope                             | Default       | Env override                                               |
| --------------------------------- | ------------- | ---------------------------------------------------------- |
| register                          | 20 / jam      | `RATE_LIMIT_REGISTER_MAX`, `RATE_LIMIT_REGISTER_WINDOW_MS` |
| login                             | 10 / 5 menit  | `RATE_LIMIT_LOGIN_MAX`, `RATE_LIMIT_LOGIN_WINDOW_MS`       |
| buat kode pairing                 | 30 / 10 menit | `RATE_LIMIT_PAIRINGS_*`                                    |
| klaim pairing                     | 30 / 10 menit | `RATE_LIMIT_PAIR_*`                                        |
| onboarding                        | 20 / jam      | `RATE_LIMIT_ONBOARDING_*`                                  |
| sync (push/pull/stream/bootstrap) | 600 / menit   | `RATE_LIMIT_SYNC_*`                                        |
| katalog                           | 300 / menit   | `RATE_LIMIT_CATALOG_*`                                     |

Respons `429` menyertakan `Retry-After`, `X-RateLimit-Limit`, dan
`X-RateLimit-Remaining`. Test: `apps/api/test/rate-limit.test.ts`.

Catatan produksi:

- Set `TRUST_PROXY=true` hanya jika API berada di belakang reverse proxy
  tepercaya (sudah diatur di `infra/compose.prod.yaml`). Tanpa itu semua klien
  terlihat sebagai IP proxy.
- `RATE_LIMIT_DISABLED=true` hanya untuk test lokal.
- Jika API dijalankan lebih dari satu instance, ganti store in-memory dengan
  Redis/Postgres.

## CORS

Origin native yang diizinkan: `https://localhost`, `capacitor://localhost`,
`tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost`,
`http://localhost`, `http://localhost:5173`, `http://localhost:4173`.

Tambahan lewat `APP_ORIGIN` dan `CORS_ORIGINS` (dipisah koma). Route SSE
`/v1/sync/stream` menulis header CORS sendiri karena `reply.hijack()`.
Test: `apps/api/test/cors.test.ts`.

## CSP & header web

`vite preview` dan Caddy (`infra/Caddyfile`) mengirim:

- `Content-Security-Policy`: `default-src 'self'`, `script-src 'self'
  'wasm-unsafe-eval'` (SQLite WASM), `style-src 'self' 'unsafe-inline'`
  (inline style React), `connect-src 'self' https:`, worker/blob untuk SQLite
  worker, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`.
- `Cross-Origin-Opener-Policy: same-origin`,
  `Cross-Origin-Embedder-Policy: require-corp`,
  `Cross-Origin-Resource-Policy: same-origin`.
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`,
  `Permissions-Policy: camera=(self), microphone=(), geolocation=()`.

API juga mengirim `X-Content-Type-Options`, `X-Frame-Options`, dan
`Referrer-Policy` untuk semua respons.

## Secret & dependency audit

- Jangan commit `.env`, keystore (`*.jks`), atau `keystore.properties`.
  Keystore release lokal ada di `~/.config/jualinaja/release.jks`.
- `BETTER_AUTH_SECRET` minimal 32 karakter acak; ganti jika bocor.
- Jalankan `pnpm audit:prod` secara berkala. F8 memperbarui Capacitor ke
  8.7.2 untuk menutup advisory kritis GHSA-rvm3-566m-v7fv.
- Residual: 1 advisory moderate `esbuild <=0.24.2` lewat rantai
  `better-auth > drizzle-kit > @esbuild-kit/*` (tooling build/drizzle-kit,
  bukan runtime API). Dipantau sampai upstream merilis perbaikan.
