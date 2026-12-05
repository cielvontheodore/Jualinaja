# Arsitektur — Jualinaja

> Status: draft v0.1 · 5 Desember 2026
> Dokumen terkait: [techstack.md](./techstack.md) · [features.md](./features.md) · [functionalities.md](./functionalities.md) · [implementation-plan.md](./implementation-plan.md)

## 1. Tujuan & batasan

**Tujuan arsitektur**

1. Kasir tetap 100% fungsional tanpa internet: jual, bayar tunai, cetak struk, refund, buka/tutup shift, lihat laporan.
2. Beberapa device (HP, tablet, PC, desktop) dalam satu toko melihat data yang sama setelah sinkron, tanpa saling menimpa transaksi.
3. Server bisa di-self-host oleh siapa saja dengan satu `docker compose up`.
4. Data transaksi tidak pernah hilang; setiap mutasi idempoten dan dapat diputar ulang.
5. Satu codebase untuk web, desktop, dan mobile.

**Batasan**

- MVP: satu bisnis (single tenant) dengan satu atau beberapa outlet. Skema sudah menyiapkan `business_id` agar multi-tenant SaaS mungkin di masa depan, tetapi bukan target.
- Tidak ada microservices, tidak ada Redis, tidak ada server realtime khusus.
- Jam device tidak dipercaya untuk urutan data.
- Pembayaran non-tunai online (QRIS dinamis) bergantung pada PJP; tunai dan QRIS statis selalu tersedia offline.

## 2. Konteks sistem

```mermaid
flowchart LR
  Owner["Owner / Admin"] --> App["Jualinaja App<br/>PWA · Desktop · Mobile"]
  Cashier["Kasir"] --> App
  App --> Printer["Printer thermal<br/>USB · Serial · BLE · TCP"]
  App --> Scanner["Barcode scanner<br/>HID · kamera"]
  App --> Drawer["Cash drawer"]
  App <-->|"HTTPS / SSE"| API["Jualinaja API"]
  API --> PG[("PostgreSQL")]
  API --> S3[("Object storage")]
  API --> Worker["Worker<br/>pg-boss"]
  Worker --> PJP["Payment gateway<br/>QRIS dinamis"]
  Worker --> Mail["SMTP"]
  App --> WA["WhatsApp deep link"]
  PJP -->|"webhook"| API
```

Aktor dan sistem eksternal: owner/admin, kasir, pelanggan (menerima struk), printer/scanner/drawer, payment gateway (opsional), SMTP (opsional), WhatsApp (deep link atau gateway opsional).

## 3. Container

```mermaid
flowchart TB
  subgraph Device["Device pengguna"]
    direction TB
    UI["React SPA<br/>routes · UI · Zustand"]
    Domain["@jualinaja/core<br/>uang · pajak · cart · order"]
    Repo["Repository layer"]
    LDB[("SQLite lokal<br/>OPFS / native")]
    Sync["@jualinaja/sync<br/>outbox · push/pull"]
    Adapters["Adapter platform<br/>db · printer · token · network"]
    UI --> Domain --> Repo --> LDB
    Repo --> Sync
    UI --> Adapters
    Sync --> Adapters
  end

  subgraph Server["Server self-host"]
    direction TB
    Caddy["Caddy<br/>TLS · static web"]
    API["Fastify API<br/>auth · catalog · sales · sync"]
    Worker["Worker pg-boss<br/>webhook · email · rekonsiliasi"]
    PG[("PostgreSQL 17")]
    MinIO[("MinIO / S3")]
    Caddy --> API
    Caddy --> Worker
    API --> PG
    Worker --> PG
    API --> MinIO
    Worker --> MinIO
  end

  Sync <-->|"POST /sync/push<br/>GET /sync/pull<br/>GET /sync/stream"| Caddy
  Worker <-->|"webhook / polling"| PJP["Payment gateway"]
```

**Prinsip penting:** SQLite lokal adalah sumber kebenaran untuk operasi kasir. Server bukan dependency runtime untuk menjual. Server adalah _system of record_ untuk sinkronisasi, manajemen user/device, QRIS dinamis, dan backup.

## 4. Arsitektur client

### 4.1 Lapisan

```
UI (React, route, komponen)
  ↓ hanya lewat hook/feature module
Feature module (pos, catalog, inventory, reports, settings)
  ↓
@jualinaja/core (domain murni, tanpa IO)
  ↓
Repository (transaksi SQLite, query, event perubahan)
  ↓
SqliteDriver (wasm | tauri | capacitor)
```

Aturan:

- Komponen UI tidak menulis SQL dan tidak memanggil `fetch` langsung.
- Setiap mutasi berjalan dalam satu transaksi SQLite: menulis entitas + `outbox` + `audit_log` lokal secara atomik.
- Setelah commit, repository memancarkan event (`orders.changed`, `products.changed`) → TanStack Query invalidate → UI re-render.
- Domain core deterministik dan bisa diuji tanpa browser.

### 4.2 Modul fitur

| Modul       | Tanggung jawab                                                |
| ----------- | ------------------------------------------------------------- |
| `pos`       | Katalog cepat, keranjang, modifier, diskon, pembayaran, struk |
| `shifts`    | Buka/tutup shift, kas awal, cash movement, hitung kas         |
| `catalog`   | Produk, varian, kategori, harga, pajak, gambar, impor CSV     |
| `inventory` | Stok, penyesuaian, opname, peringatan stok rendah             |
| `sales`     | Riwayat, detail, void, refund, cetak ulang                    |
| `reports`   | Penjualan, produk, metode bayar, shift, laba kotor, ekspor    |
| `sync`      | Status, antrean, konflik, resync penuh, pairing device        |
| `settings`  | Outlet, user, printer, struk, pajak, backup                   |
| `auth`      | Login, PIN, sesi, role                                        |

### 4.3 Alur baca & tulis

- **Baca**: query SQLite (indeks pada `outlet_id`, `created_at`, `barcode`, `sku`, `status`). Data master di-cache di memori per sesi dan diinvalidasi oleh event.
- **Tulis**: validasi domain → transaksi SQLite (entitas + outbox) → commit → update UI optimistis → trigger sync di background.
- **Cetak**: terjadi setelah commit lokal. Jika printer gagal, transaksi tetap sah; struk bisa dicetak ulang.
- **Nomor transaksi** dibuat client-side: `{outletCode}-{yyMMdd}-{deviceCode}-{counter}`. Unik per device per hari, sehingga tidak butuh server saat offline.

### 4.4 Driver database

| Platform  | Driver                          | Catatan                                                                                 |
| --------- | ------------------------------- | --------------------------------------------------------------------------------------- |
| Web       | `sqlite-wasm` + OPFS di Worker  | `navigator.storage.persist()`; fallback in-memory + peringatan bila OPFS tidak tersedia |
| Tauri     | `tauri-plugin-sql` / `rusqlite` | File di app data dir; backup file mudah                                                 |
| Capacitor | `@capacitor-community/sqlite`   | Mendukung SQLCipher (opsional v1.1)                                                     |

Web memakai Web Locks untuk mencegah dua tab menulis bersamaan. Hosting wajib mengirim
`Cross-Origin-Opener-Policy: same-origin` dan `Cross-Origin-Embedder-Policy: require-corp`
agar OPFS aktif; tanpa itu database jatuh ke mode in-memory dan data hilang saat reload.

Semua driver mengimplementasikan:

```ts
interface SqliteDriver {
  all<T>(sql: string, params?: unknown[]): Promise<T[]>
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>
  transaction<T>(fn: (tx: SqliteDriver) => Promise<T>): Promise<T>
  close(): Promise<void>
}
```

Drizzle `sqlite-proxy` memakai `all/run` di atas; migrasi dijalankan lewat driver yang sama.

## 5. Model data

### 5.1 ERD inti

```mermaid
erDiagram
  BUSINESS ||--o{ OUTLET : has
  BUSINESS ||--o{ USER : employs
  OUTLET ||--o{ DEVICE : registers
  OUTLET ||--o{ SHIFT : opens
  OUTLET ||--o{ ORDER : records
  SHIFT ||--o{ ORDER : contains
  ORDER ||--|{ ORDER_ITEM : has
  ORDER ||--o{ PAYMENT : paid_by
  ORDER ||--o{ REFUND : refunded_by
  PRODUCT ||--o{ ORDER_ITEM : sold_as
  PRODUCT ||--o{ STOCK_MOVEMENT : moves
  OUTLET ||--o{ STOCK_LEVEL : stocks
  PRODUCT ||--o{ STOCK_LEVEL : counted_in
  CATEGORY ||--o{ PRODUCT : groups
  PRODUCT ||--o{ PRODUCT_VARIANT : variant_of
  CUSTOMER ||--o{ ORDER : places
  SHIFT ||--o{ CASH_MOVEMENT : logs

  BUSINESS {
    text id PK
    text name
    text currency
    text timezone
  }
  OUTLET {
    text id PK
    text business_id FK
    text code
    text name
    int rounding_to
    int service_charge_bps
    jsonb receipt_settings
  }
  PRODUCT {
    text id PK
    text business_id FK
    text category_id FK
    text name
    text sku
    text barcode
    int sell_price
    int cost_price
    text tax_rate_id FK
    boolean track_stock
    boolean is_active
    timestamptz updated_at
  }
  ORDER {
    text id PK
    text outlet_id FK
    text shift_id FK
    text device_id FK
    text cashier_id FK
    text number
    text status
    int subtotal
    int discount_total
    int tax_total
    int service_charge
    int rounding
    int total
    int paid_total
    timestamptz client_created_at
    timestamptz server_created_at
  }
  ORDER_ITEM {
    text id PK
    text order_id FK
    text product_id FK
    text variant_id FK
    numeric qty
    int unit_price
    int line_total
    int tax_amount
  }
  PAYMENT {
    text id PK
    text order_id FK
    text method
    text provider
    text status
    int amount
    int tendered
    int change
  }
  REFUND {
    text id PK
    text order_id FK
    int total
    text reason
  }
  SHIFT {
    text id PK
    text outlet_id FK
    text status
    int opening_float
    int counted_cash
    int expected_cash
  }
  STOCK_MOVEMENT {
    text id PK
    text outlet_id FK
    text product_id FK
    numeric qty_delta
    text type
    text reference_id
    timestamptz created_at
  }
  STOCK_LEVEL {
    text outlet_id PK
    text product_id PK
    text variant_id PK
    numeric qty
  }
  CUSTOMER {
    text id PK
    text name
    text phone
    int points
  }
  CATEGORY {
    text id PK
    text name
  }
  PRODUCT_VARIANT {
    text id PK
    text product_id FK
    text name
    int sell_price
  }
  CASH_MOVEMENT {
    text id PK
    text shift_id FK
    text type
    int amount
  }
```

### 5.2 Tabel & kolom kunci

Semua ID berupa **UUIDv7** (string, sortable berdasarkan waktu), dibuat di client sehingga pembuatan data offline aman. Semua tabel syncable memiliki `business_id`, `created_at`, `updated_at`, `deleted_at` (soft delete), dan `version` (untuk optimistic concurrency) bila mutable.

**Identitas & tenancy**

- `businesses(id, name, currency, timezone, created_at, updated_at)`
- `outlets(id, business_id, code, name, address, phone, tax_mode, service_charge_bps, rounding_to, receipt_settings jsonb, is_active)`
- `users(id, name, email, phone, password_hash, pin_hash, status, created_at)`
- `memberships(id, user_id, business_id, role, outlet_scope jsonb)` — role: `owner | admin | cashier | viewer`; `outlet_scope` = `"all"` atau daftar `outlet_id`.
- `devices(id, business_id, outlet_id, name, platform, app_version, status, last_seen_at, created_at, revoked_at)`
- `sessions` — dikelola Better Auth (server).

**Katalog**

- `categories(id, business_id, name, sort_order, parent_id, deleted_at)`
- `products(id, business_id, category_id, name, sku, barcode, unit, description, image_key, sell_price, cost_price, tax_rate_id, track_stock, is_active, sort_order, version, ...timestamps)`
- `product_variants(id, product_id, name, sku, barcode, sell_price, cost_price, is_default, sort_order, version)`
- `modifier_groups(id, business_id, name, min_select, max_select, required)`
- `modifiers(id, group_id, name, price, sort_order)`
- `product_modifier_groups(product_id, group_id, sort_order)`
- `price_tiers(id, business_id, name)` + `product_prices(product_id, variant_id, tier_id, price)` (v1.1)
- `tax_rates(id, business_id, name, rate_bps, is_inclusive, is_default)`
- `discounts(id, business_id, name, type, scope, value, code, min_purchase, starts_at, ends_at, is_active)` (v1.1)
- `customers(id, business_id, name, phone, email, note, points, total_spent, last_visit_at, version, ...timestamps)`

**Penjualan**

- `orders(id, business_id, outlet_id, device_id, shift_id, cashier_id, customer_id, number, status, subtotal, item_discount_total, order_discount_total, tax_total, service_charge, rounding, total, paid_total, change_due, note, client_created_at, server_created_at, voided_at, void_reason, version)`
- `order_items(id, order_id, product_id, variant_id, name_snapshot, sku_snapshot, qty numeric(12,3), unit_price, unit_cost, discount_amount, tax_rate_bps, tax_amount, line_subtotal, line_total, note)`
- `order_item_modifiers(id, order_item_id, modifier_id, name_snapshot, price)`
- `order_discounts(id, order_id, discount_id, name_snapshot, type, value, amount, scope, approved_by)`
- `payments(id, business_id, outlet_id, order_id, method, provider, provider_ref, amount, tendered, change, status, paid_at, expires_at, metadata jsonb, idempotency_key, seq)`
- `refunds(id, business_id, outlet_id, order_id, device_id, cashier_id, approved_by, reason, total, created_at, seq)`
- `refund_items(id, refund_id, order_item_id, qty, amount, restock)`
- `refund_payments(id, refund_id, payment_id, amount, method, reference)`

**Shift & kas**

- `shifts(id, outlet_id, device_id, opened_by, opened_at, opening_float, closed_by, closed_at, counted_cash, expected_cash, difference, status, note, version)`
- `cash_movements(id, shift_id, type, amount, reason, created_by, created_at, seq)` — type: `in | out | drop | pickup`

**Inventori**

- `stock_movements(id, business_id, outlet_id, product_id, variant_id, qty_delta, type, reference_type, reference_id, unit_cost, note, created_by, created_at, seq)` — **append-only**. type: `sale | refund | adjustment | opname | purchase_receive | transfer_in | transfer_out | waste`
- `stock_levels(outlet_id, product_id, variant_id, qty, updated_at)` — cache materialized, **tidak pernah** menjadi sumber kebenaran; dihitung ulang dari movement.
- `suppliers`, `purchases`, `purchase_items` (v1.1)

**Sync & audit**

- Client: `outbox(id, mutation_id, type, payload jsonb, status, attempts, last_error, next_retry_at, created_at)`, `sync_state(key, cursor, last_sync_at)`, `sync_conflicts(id, mutation_id, entity, row_id, local jsonb, remote jsonb, created_at)`.
- Server: `change_log(seq bigserial, business_id, outlet_id, entity, row_id, op, payload jsonb, created_at)` dengan indeks `(business_id, seq)`. `idempotency_keys(business_id, mutation_id, response jsonb, created_at)` dengan unique `(business_id, mutation_id)`.
- `audit_logs(id, business_id, outlet_id, actor_id, device_id, action, entity, entity_id, before jsonb, after jsonb, ip, created_at)` — append-only.

### 5.3 Aturan integritas

- Uang: `BIGINT` integer rupiah. Tidak ada float di jalur uang.
- Kuantitas: `NUMERIC(12,3)`.
- Snapshot wajib: `order_items` menyimpan nama, SKU, harga, dan cost saat transaksi. Perubahan produk tidak boleh mengubah histori.
- `orders.total = subtotal - item_discount_total - order_discount_total + tax_total + service_charge + rounding`.
- `paid_total = Σ payments.amount` (yang berstatus `paid`).
- Stok tidak boleh di-`UPDATE` langsung; selalu lewat `stock_movements` lalu refresh `stock_levels`.
- Soft delete untuk master data; hard delete hanya lewat job pembersihan setelah 90 hari dan hanya jika tidak direferensikan.

## 6. Sinkronisasi offline-first

### 6.1 Ringkasan protokol

```mermaid
sequenceDiagram
  autonumber
  participant UI as UI
  participant DB as SQLite lokal
  participant Out as Outbox
  participant API as API
  participant PG as PostgreSQL

  UI->>DB: BEGIN
  UI->>DB: insert order + items + payment
  UI->>Out: insert mutation (mutation_id)
  UI->>DB: COMMIT
  UI-->>UI: struk & UI sukses (tanpa jaringan)

  Note over Out,API: koneksi tersedia / app foreground
  Out->>API: POST /v1/sync/push {mutations[]}
  API->>PG: BEGIN per mutation
  API->>PG: validasi + upsert + change_log
  API->>PG: simpan idempotency_keys
  API->>PG: COMMIT
  API-->>Out: 200 {results[], next_cursor}
  Out->>DB: tandai acked, update version lokal

  API->>PG: SELECT change_log WHERE seq > cursor
  API-->>DB: GET /v1/sync/pull?since=... (dipanggil client)
  DB->>DB: upsert payload idempoten
  DB->>DB: update sync_state.cursor
```

**Siklus sync**: `push` (drain outbox) → `pull` (ambil perubahan device lain) → `ack cursor`. Dipicu saat: app foreground, jaringan pulih, setelah transaksi, setiap 30 detik saat idle online, dan setelah menerima sinyal SSE.

### 6.2 Entitas & perintah

Mutasi dikirim sebagai **command aggregate**, bukan baris mentah:

| Command                      | Isi                                              | Sifat                    |
| ---------------------------- | ------------------------------------------------ | ------------------------ |
| `sale.create`                | order + items + modifiers + discounts + payments | append-only              |
| `sale.void`                  | order_id, reason, approver                       | transisi status          |
| `refund.create`              | refund + items + refund_payments                 | append-only              |
| `shift.open` / `shift.close` | shift                                            | append-only + transisi   |
| `cash.movement`              | cash movement                                    | append-only              |
| `stock.adjust`               | stock movement                                   | append-only              |
| `stock.opname`               | sekumpulan movement koreksi                      | append-only              |
| `catalog.upsert`             | product/variant/category/tax                     | mutable + `base_version` |
| `catalog.delete`             | id, `base_version`                               | soft delete              |
| `customer.upsert`            | customer                                         | mutable                  |
| `settings.update`            | outlet/business settings                         | mutable                  |
| `purchase.create`            | purchase + items                                 | append-only (v1.1)       |
| `transfer.create`            | transfer + movements                             | append-only (v1.1)       |

Setiap command memiliki `mutation_id` (UUIDv7) dan `payload` yang divalidasi Zod di server dengan skema yang sama seperti client.

### 6.3 Penomoran & urutan

- **ID**: UUIDv7 dari client. Tidak ada negosiasi ID.
- **Urutan global**: `change_log.seq` (`BIGSERIAL`) diberikan server saat menulis. Pull memakai `seq`, bukan `created_at`.
- **Nomor struk**: dibuat client (`OUTLET-YYMMDD-DEVICE-NNNN`), unik per business. Jika server menemukan duplikat (kasus sangat langka), command ditolak dengan kode `DUPLICATE_NUMBER` dan client menawarkan ganti nomor — bukan mengganti transaksi.
- **Jam**: `client_created_at` disimpan apa adanya untuk tampilan, tetapi laporan dan urutan memakai `server_created_at`/`seq`. Jika selisih jam device > 10 menit, UI menampilkan peringatan.

### 6.4 Idempotensi & retry

- `(business_id, mutation_id)` unik di `idempotency_keys`. Request ulang mengembalikan respons tersimpan, bukan menulis dua kali.
- Outbox punya status `pending → in_flight → acked | retry | failed`. Backoff: 2s, 5s, 15s, 60s, 5m, 15m, lalu tiap 30m.
- Batch maksimal 50 command / 1 MB. Jika satu command gagal validasi, command lain tetap diproses; hasil per-command dikembalikan.
- `failed` permanen (mis. konflik versi berulang) dipindahkan ke `sync_conflicts`, ditampilkan di UI, dan **tidak pernah dibuang otomatis**.

### 6.5 Resolusi konflik

| Entitas                                                             | Strategi                                   | Perilaku                                                                                                                     |
| ------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Order, payment, refund, stock movement, shift, cash movement, audit | Append-only                                | Tidak ada konflik data; konflik hanya pada transisi status (mis. void order yang sudah direfund) → ditolak dengan kode jelas |
| Product, variant, category, tax, customer, settings                 | Optimistic concurrency (`base_version`)    | Mismatch → `409 CONFLICT` + snapshot server; UI menampilkan diff dan pilihan "muat ulang" / "terapkan ulang"                 |
| Stock level                                                         | Turunan                                    | Tidak pernah dikirim client; server dan client menghitung dari movement                                                      |
| Payment status                                                      | Server authoritative untuk provider online | Webhook/polling menang; client hanya menampilkan status                                                                      |
| Nomor struk                                                         | Unique constraint                          | Client mengganti nomor, data lain tetap                                                                                      |
| Sale yang tiba terlambat                                            | Diterima                                   | `server_created_at` = waktu terima; laporan memakai `client_created_at` untuk tanggal bisnis                                 |

**Prinsip keselamatan uang**: penjualan tunai yang sudah selesai di device _tidak boleh ditolak_ server karena stok negatif atau harga berubah. Server menerima, menandai `needs_review` bila total tidak cocok, dan menulis audit. Yang ditolak hanya duplikat, referensi yang tidak ada, atau pelanggaran otorisasi.

### 6.6 Bootstrap & resync

- Device baru: pairing → `GET /v1/sync/bootstrap` (snapshot per tabel, paginated 1000 baris, cursor) → simpan → baru menerima transaksi.
- Resync penuh: tombol di Settings → hapus data lokal (kecuali outbox yang belum terkirim) → bootstrap ulang. Outbox dikirim lebih dulu.
- Perubahan skema: `schema_version` di handshake. Jika client terlalu lama, server menolak dengan `426 UPGRADE_REQUIRED`; client menampilkan instruksi update.

### 6.7 Efisiensi & pemeliharaan

- Pull hanya mengembalikan entitas yang berubah, dengan payload penuh (snapshot) agar penerapan idempoten dan tidak butuh urutan field.
- `change_log` dikompaksi job harian: pertahankan hanya baris terbaru per `(entity, row_id)` yang lebih tua dari 30 hari, kecuali `op=delete` (tombstone disimpan 1 tahun).
- Device yang offline > 90 hari diminta full resync (cursor terlalu tua / log sudah dikompaksi).
- Ukuran payload struk: struk digital disimpan di server sebagai hasil render/ringkasan, bukan blob gambar.

## 7. Alur transaksi

### 7.1 Penjualan offline (happy path)

1. Kasir scan/cari produk → tambah ke keranjang (qty, varian, modifier).
2. Terapkan diskon item/order (validasi izin jika melebihi batas).
3. Pilih metode bayar → hitung total, pajak, service, pembulatan.
4. Konfirmasi → `BEGIN`; tulis `orders`, `order_items`, `order_item_modifiers`, `order_discounts`, `payments`, `stock_movements` (jika `track_stock`), `audit_logs`, `outbox`; `COMMIT`.
5. Cetak struk (ESC/POS atau HTML). Jika printer gagal → tampilkan opsi cetak ulang; transaksi tetap sah.
6. UI menampilkan "Tersimpan • menunggu sinkron (1)".

### 7.2 Pembayaran online (QRIS dinamis)

1. Client membuat order lokal berstatus `awaiting_payment` dengan payment `pending`.
2. Online: `POST /v1/payments/charges` → provider membuat QR → client menampilkan QR + countdown.
3. Webhook provider masuk ke API (verifikasi signature) → update payment `paid` → tulis `change_log`.
4. Client menerima perubahan via pull/SSE → order menjadi `paid` → struk otomatis.
5. Offline atau provider gagal: kasir memakai **QRIS statis** (gambar QR merchant), lalu menandai lunas secara manual dengan referensi; payment `paid`, `provider=manual`, dicatat di audit.

### 7.3 Refund / void

- **Void** hanya untuk order yang belum diselesaikan shift dan belum direfund; butuh role admin/owner atau PIN approval.
- **Refund** penuh/sebagian: membuat `refunds` + `refund_items` + `refund_payments`; mengembalikan stok via `stock_movements` (`refund`) jika `restock=true`; tidak mengubah order asli selain status agregat.
- Refund tunai mengurangi kas shift berjalan; refund non-tunai dicatat sebagai kewajiban manual ke PJP.

## 8. Abstraksi hardware

```ts
interface PrinterAdapter {
  readonly kind: 'usb' | 'serial' | 'ble' | 'tcp' | 'html'
  connect(config: PrinterConfig): Promise<void>
  print(bytes: Uint8Array | string): Promise<void>
  kickDrawer?(): Promise<void>
  disconnect(): Promise<void>
}

interface ScannerAdapter {
  readonly kind: 'hid' | 'camera'
  start(onScan: (code: string) => void): Promise<void>
  stop(): Promise<void>
}
```

- Deteksi kemampuan per platform (lihat matriks di [techstack.md §5](./techstack.md#5-matriks-kemampuan-platform)).
- Konfigurasi printer disimpan per device (local settings), bukan per bisnis: nama, koneksi, lebar kertas, charset, logo, jumlah salinan.
- **Test print** wajib ada di onboarding dan settings.
- Charset: default CP437/CP1252; dukungan CP1252/UTF-8 untuk printer yang mendukung. Karakter non-ASCII (emoji) disaring agar tidak merusak struk.
- Fallback HTML print selalu tersedia; UI memberi tahu fitur yang hilang (drawer, cutter, logo).

## 9. Keamanan & otorisasi

- **Auth**: email/password untuk owner/admin; kasir memakai PIN setelah device dipasangkan.
- **Pairing**: owner membuka Settings → Device → tampilkan QR berisi `pairing_token` (TTL 5 menit). Device memindai, mengirim nama/platform, owner menyetujui. Server membuat `devices` + refresh token device.
- **Token**: access JWT EdDSA berumur 60 menit (diperbarui otomatis saat online), refresh 180 hari terikat device. Offline: sesi lokal + PIN; penjualan tetap jalan, sync menunggu login ulang bila refresh kedaluwarsa.
- **Otorisasi**: dicek di service layer. Setiap query menyertakan `business_id` dari sesi dan `outlet_id` yang diizinkan. Role:
  - `owner`: semua, termasuk user/device/settings.
  - `admin`: operasional + katalog + laporan; tidak bisa menghapus bisnis.
  - `cashier`: POS, shift sendiri, refund dengan approval.
  - `viewer`: laporan read-only.
- **Approval**: void, refund, diskon di atas batas, dan buka kas drawer di luar transaksi memerlukan PIN admin/owner. Approval dicatat di audit.
- **Audit**: append-only; tidak ada UI untuk menghapus. Retensi minimal 2 tahun.
- **Perlindungan data**: PII pelanggan minimal (nama/telepon opsional), tidak ada data kartu (EDC ditangani mesin bank), log tidak memuat token/PAN.
- **Rate limit** di auth, pairing, dan webhook; CSP; validasi ukuran payload sync.
- **Local DB**: belum terenkripsi di web (risiko diterima & didokumentasikan); Tauri/Capacitor dapat mengaktifkan SQLCipher di v1.1. Device wajib punya PIN/lock screen dan app PIN.

## 10. Topologi deployment

### 10.1 Cloud / VPS (default)

```mermaid
flowchart LR
  Net["Internet"] --> Caddy
  subgraph VPS["VPS 2 vCPU / 4 GB"]
    Caddy --> Web["Static web build"]
    Caddy --> API["API container"]
    API --> PG[("Postgres volume")]
    Worker["Worker container"] --> PG
    API --> MinIO[("MinIO volume")]
    Backup["Backup cron"] --> PG
    Backup --> Offsite[("S3 offsite")]
  end
  Devices["Device toko"] --> Net
```

- TLS otomatis (Caddy + Let's Encrypt).
- Backup harian `pg_dump` + mirror bucket, retensi 30 hari, uji restore bulanan.
- Update: `docker compose pull && docker compose up -d`, migrasi otomatis dengan backup pra-migrasi.
- Kebutuhan minimum: 2 vCPU, 4 GB RAM, 40 GB SSD (tanpa gambar besar).

### 10.2 On-premise / LAN

- Mini PC di toko menjalankan compose yang sama; device mengakses `https://kasir.toko.local` (Caddy internal CA) atau IP + TLS self-signed yang dipasang sekali.
- Internet mati → semua device tetap sync lewat LAN.
- Jika ada beberapa outlet: satu server pusat (cloud) + opsional cache lokal; atau semua outlet online ke pusat. MVP: satu server, multi-outlet dengan `outlet_id`.

### 10.3 Standalone desktop (v2, di luar MVP)

- Tauri tanpa server, SQLite lokal, tanpa multi-device. Cocok untuk warung satu device. Skema dan domain sudah mendukung; yang perlu ditambah adalah mode auth lokal dan menonaktifkan sync.

## 11. Multi-outlet & multi-device

- Semua data operasional memiliki `outlet_id`; user bisa dibatasi ke outlet tertentu via `memberships.outlet_scope`.
- Stok per outlet (`stock_levels`), transfer antar-outlet menghasilkan dua movement (`transfer_out`, `transfer_in`) dalam satu command.
- Laporan bisa difilter per outlet atau agregat bisnis.
- Device terdaftar per outlet; device bisa dipindahkan oleh admin (audit).
- Tidak ada konsensus realtime antar kasir untuk stok: stok negatif mungkin terjadi saat offline dan diselesaikan lewat opname/penyesuaian. Ini keputusan sadar (lebih baik jual daripada blokir kasir).

## 12. Non-functional & durabilitas

| Aspek                    | Target / keputusan                                                       |
| ------------------------ | ------------------------------------------------------------------------ |
| Ketersediaan kasir       | 100% tanpa server; hanya butuh listrik & printer                         |
| Kehilangan data maksimum | 0 transaksi (outbox persisten, commit atomik)                            |
| RPO server               | ≤ 24 jam (backup harian); opsional WAL archiving untuk RPO < 5 menit     |
| RTO                      | ≤ 1 jam (restore compose + volume)                                       |
| Kapasitas                | 10 device/toko, 50 ribu transaksi/bulan, 10 ribu SKU                     |
| Latensi sync             | < 5 detik setelah online (100 mutasi)                                    |
| Retensi lokal            | Semua transaksi; arsip opsional setelah 3 tahun                          |
| Observability            | Log JSON, request id, metric sync (lag, outbox, konflik), health check   |
| Aksesibilitas            | WCAG 2.1 AA untuk alur utama                                             |
| i18n                     | `id-ID` default, `en` disiapkan; waktu `Asia/Jakarta` default per bisnis |
| Mata uang                | IDR (integer); kode mata uang disimpan agar bisa diperluas               |

## 13. Keputusan arsitektur (ADR ringkas)

| ID      | Keputusan                                | Alternatif                                    | Alasan                                                           |
| ------- | ---------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------- |
| ADR-001 | Satu React SPA + Tauri/Capacitor         | Flutter, React Native + Electron              | Satu UI, biaya perawatan rendah, PWA instan                      |
| ADR-002 | Custom command-based sync                | PowerSync, ElectricSQL, Replicache/Zero, RxDB | Kontrol penuh, cocok append-only, tanpa lisensi/service tambahan |
| ADR-003 | SQLite di semua platform                 | IndexedDB/Dexie, PouchDB                      | SQL untuk laporan, skema portabel, transaksi ACID                |
| ADR-004 | UUIDv7 dari client                       | auto-increment, ULID                          | Pembuatan offline aman, sortable, tidak butuh koordinasi         |
| ADR-005 | `change_log.seq` untuk pull              | timestamp, logical clock                      | Tidak bergantung jam device, pagination stabil                   |
| ADR-006 | Append-only untuk transaksi              | CRDT untuk semua tabel                        | Sederhana, audit-friendly; CRDT tidak perlu untuk penjualan      |
| ADR-007 | Optimistic concurrency untuk master data | LWW by timestamp                              | Mencegah kehilangan edit tanpa UI konflik yang rumit             |
| ADR-008 | Postgres + Fastify monolith              | Supabase, microservices                       | Self-host ringan, satu bahasa, mudah diaudit                     |
| ADR-009 | QRIS pluggable + mode statis manual      | Hanya satu PJP                                | UMKM tanpa merchant account tetap bisa jalan                     |
| ADR-010 | Konfigurasi printer per device           | Per bisnis                                    | Printer berbeda di tiap kasir; pairing device sudah ada          |
| ADR-011 | AGPL-3.0                                 | MIT, Apache-2.0                               | Mencegah SaaS tertutup mengeksploitasi tanpa kontribusi          |
| ADR-012 | Tanpa enkripsi DB web di MVP             | SQLCipher semua platform                      | OPFS belum mendukung; risiko dimitigasi PIN/OS                   |

## 14. Risiko arsitektural

| Risiko                            | Dampak                       | Mitigasi                                                                                       |
| --------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------- |
| Fragmentasi printer & driver      | Cetak gagal di lapangan      | Matriks perangkat teruji, fallback HTML print, test print, dokumentasi model yang didukung     |
| OPFS eviction / kuota browser     | Data lokal hilang            | `persist()`, peringatan, dorong install PWA, rekomendasi Tauri untuk toko, backup/export rutin |
| Stok negatif saat offline         | Data stok tidak akurat       | Kebijakan izinkan + alert, opname, laporan selisih, audit                                      |
| Konflik edit katalog              | Perubahan tertimpa           | `base_version` + UI konflik, bukan LWW diam-diam                                               |
| QRIS dinamis butuh onboarding PJP | Fitur tidak tersedia di awal | Mode statis manual sebagai default, adapter bertahap                                           |
| Jam device salah                  | Tanggal laporan kacau        | Peringatan skew, tanggal bisnis dari `client_created_at` + koreksi manual shift                |
| Server down saat tutup toko       | Data belum ter-backup        | Outbox persisten, export harian otomatis ke file, sinkron saat pulih                           |
| Kompleksitas sync                 | Bug kehilangan data          | Property test, uji dua client, idempotency, dead-letter yang terlihat                          |
| Lisensi dependensi berubah        | Risiko hukum                 | Pin versi, license check di CI, audit sebelum upgrade                                          |
