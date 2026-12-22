const NATIVE_ORIGINS = [
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
  'http://localhost:5173',
  'http://localhost:4173',
  'tauri://localhost',
  'http://tauri.localhost',
  'https://tauri.localhost',
]

export function allowedOrigins(): string[] {
  const extra = [process.env.APP_ORIGIN ?? '', ...(process.env.CORS_ORIGINS ?? '').split(',')]
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0)
  return [...new Set([...NATIVE_ORIGINS, ...extra])]
}

export function isAllowedOrigin(origin: string | undefined): boolean {
  return !origin || allowedOrigins().includes(origin)
}
