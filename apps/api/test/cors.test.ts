import { afterAll, beforeAll, describe, expect, it } from 'vitest'

process.env.BETTER_AUTH_SECRET ??= 'test-secret-at-least-32-characters-long'

const { buildApp } = await import('../src/app.ts')

describe('CORS', () => {
  let app: ReturnType<typeof buildApp>

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  afterAll(async () => {
    await app.close()
  })

  it('allows preflight from Capacitor Android origin', async () => {
    const response = await app.inject({
      method: 'OPTIONS',
      url: '/v1/sync/push',
      headers: {
        origin: 'https://localhost',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization,content-type',
      },
    })
    expect(response.statusCode).toBe(204)
    expect(response.headers['access-control-allow-origin']).toBe('https://localhost')
    expect(String(response.headers['access-control-allow-methods'])).toContain('POST')
    expect(String(response.headers['access-control-allow-headers']).toLowerCase()).toContain(
      'authorization',
    )
  })

  it('allows configured APP_ORIGIN and rejects unknown origins', async () => {
    process.env.APP_ORIGIN = 'https://pos.example.test'
    const configured = buildApp()
    await configured.ready()
    const allowed = await configured.inject({
      method: 'OPTIONS',
      url: '/v1/auth/login',
      headers: {
        origin: 'https://pos.example.test',
        'access-control-request-method': 'POST',
      },
    })
    expect(allowed.headers['access-control-allow-origin']).toBe('https://pos.example.test')
    await configured.close()

    const rejected = await app.inject({
      method: 'OPTIONS',
      url: '/v1/auth/login',
      headers: {
        origin: 'https://evil.example',
        'access-control-request-method': 'POST',
      },
    })
    expect(rejected.headers['access-control-allow-origin']).toBeUndefined()
    delete process.env.APP_ORIGIN
  })
})
