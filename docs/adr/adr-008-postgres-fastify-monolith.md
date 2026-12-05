# ADR-008: Postgres + Fastify monolith

- Status: Accepted
- Tanggal: 5 Desember 2026

## Konteks

Keputusan ini diambil saat fase perencanaan F0. Ringkasan lengkap ada di [architecture.md](../architecture.md) §13.

## Keputusan

Backend berupa satu aplikasi Fastify dengan PostgreSQL 17 dan object storage S3-compatible.

## Alternatif

Supabase, microservices.

## Alasan

Self-host ringan, satu bahasa, dan mudah diaudit.

## Konsekuensi

Satu proses menjadi batas skala awal. Pisahkan modul secara internal agar bisa dipecah bila perlu.
