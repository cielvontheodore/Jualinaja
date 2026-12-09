import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Semua test API memakai satu database Postgres; jangan jalankan file paralel.
    fileParallelism: false,
  },
})
