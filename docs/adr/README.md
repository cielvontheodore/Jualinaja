# Architecture Decision Records

Keputusan arsitektur Jualinaja. Satu file per keputusan; ringkasannya juga ada di [architecture.md](../architecture.md) §13.

| ID                                                         | Keputusan                                | Status   |
| ---------------------------------------------------------- | ---------------------------------------- | -------- |
| [ADR-001](./adr-001-satu-react-spa.md)                     | Satu React SPA + Tauri/Capacitor         | Accepted |
| [ADR-002](./adr-002-custom-command-sync.md)                | Custom command-based sync                | Accepted |
| [ADR-003](./adr-003-sqlite-di-semua-platform.md)           | SQLite di semua platform                 | Accepted |
| [ADR-004](./adr-004-uuidv7-dari-client.md)                 | UUIDv7 dari client                       | Accepted |
| [ADR-005](./adr-005-change-log-seq-untuk-pull.md)          | `change_log.seq` untuk pull              | Accepted |
| [ADR-006](./adr-006-append-only-transaksi.md)              | Append-only untuk transaksi              | Accepted |
| [ADR-007](./adr-007-optimistic-concurrency-master-data.md) | Optimistic concurrency untuk master data | Accepted |
| [ADR-008](./adr-008-postgres-fastify-monolith.md)          | Postgres + Fastify monolith              | Accepted |
| [ADR-009](./adr-009-qris-pluggable-mode-statis.md)         | QRIS pluggable + mode statis manual      | Accepted |
| [ADR-010](./adr-010-konfigurasi-printer-per-device.md)     | Konfigurasi printer per device           | Accepted |
| [ADR-011](./adr-011-agpl-3-0.md)                           | Lisensi AGPL-3.0-or-later                | Accepted |
| [ADR-012](./adr-012-tanpa-enkripsi-db-web-mvp.md)          | Tanpa enkripsi database web di MVP       | Accepted |

## Menambah ADR

1. Salin format file yang ada.
2. Nomor berikutnya, status `Proposed` sampai disepakati.
3. Jangan mengubah ADR yang sudah `Accepted`; buat ADR baru yang menggantikannya.
