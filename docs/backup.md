# Backup, restore, dan rollback

## Backup produksi (Docker Compose)

```bash
docker compose --env-file .env -f infra/compose.prod.yaml exec -T postgres \
  pg_dump -U jualinaja -Fc jualinaja > backup-$(date +%F-%H%M).dump
```

Simpan di disk eksternal/offsite, jangan hanya di volume yang sama. Uji restore
berkala.

## Restore produksi

```bash
docker compose --env-file .env -f infra/compose.prod.yaml stop api
docker compose --env-file .env -f infra/compose.prod.yaml exec -T postgres \
  psql -U jualinaja -d postgres -c "DROP DATABASE jualinaja;"
docker compose --env-file .env -f infra/compose.prod.yaml exec -T postgres \
  psql -U jualinaja -d postgres -c "CREATE DATABASE jualinaja OWNER jualinaja;"
docker compose --env-file .env -f infra/compose.prod.yaml exec -T postgres \
  pg_restore -U jualinaja -d jualinaja --no-owner --no-privileges < backup-YYYY-MM-DD-HHMM.dump
docker compose --env-file .env -f infra/compose.prod.yaml start api
```

Setelah restore, cek `https://<domain>/health/ready` dan login owner.

## Restore drill (otomatis + checksum)

Script `scripts/backup-restore-drill.sh`:

1. `pg_dump` database sumber (format custom).
2. Restore ke database sementara.
3. Menghitung checksum isi semua tabel (public + drizzle) di sumber dan hasil
   restore dengan query deterministik.
4. Gagal jika checksum berbeda; database sementara selalu dihapus.

Butuh Docker dan Python 3 (tidak butuh `pg_dump` di host):

```bash
DATABASE_URL=postgres://jualinaja:jualinaja@localhost:5432/jualinaja \
  pnpm backup:drill
```

Variabel opsional: `BACKUP_FILE=...` dan `KEEP_BACKUP=1` untuk menyimpan file
dump, `POSTGRES_DOCKER_IMAGE=postgres:17-alpine` untuk ganti image.

## Migrasi & rollback

- Migrasi Drizzle bersifat forward-only (tidak ada down migration otomatis).
- Selalu backup sebelum migrasi (`DB_AUTO_MIGRATE=true` di compose produksi
  menjalankan migrasi saat API start).
- Rollback aplikasi: stop API, restore dump yang dibuat tepat sebelum migrasi,
  deploy image versi sebelumnya, lalu start API.
- Jangan mengedit migrasi yang sudah pernah diterapkan; buat migrasi baru.
- Untuk perubahan skema besar, uji dulu `pnpm db:server:migrate` pada salinan
  database hasil restore drill.
