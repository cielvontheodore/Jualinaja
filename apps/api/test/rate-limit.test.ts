import { afterAll, beforeAll, describe, expect, it } from 'vitest'

process.env.BETTER_AUTH_SECRET ??= 'test-secret-at-least-32-characters-long'

const { buildApp } = await import('../src/app.ts')

describe('rate limit', () => {
  let app: ReturnType<typeof buildApp>

  beforeAll(async () => {
    app = buildApp({
      rateLimit: {
        login: { max: 2, windowMs: 60_000 },
        pair: { max: 1, windowMs: 60_000 },
      },
    })
    await app.ready()
  })

  afterAll(async () => {
    await app.close()
  })

  it('menolak percobaan login berulang dengan 429 dan Retry-After', async () => {
    const first = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: {},
      remoteAddress: '10.0.0.10',
    })
    const second = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: {},
      remoteAddress: '10.0.0.10',
    })
    expect(first.statusCode).toBe(400)
    expect(second.statusCode).toBe(400)

    const third = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: {},
      remoteAddress: '10.0.0.10',
    })
    expect(third.statusCode).toBe(429)
    expect(third.headers['retry-after']).toBeTruthy()
    expect(third.headers['x-ratelimit-limit']).toBe('2')
    expect(third.json().error).toContain('Terlalu banyak')

    const otherIp = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: {},
      remoteAddress: '10.0.0.11',
    })
    expect(otherIp.statusCode).toBe(400)
  })

  it('membatasi klaim kode pairing', async () => {
    const first = await app.inject({
      method: 'POST',
      url: '/v1/devices/pair',
      payload: { code: 'abc' },
      remoteAddress: '10.0.0.20',
    })
    expect(first.statusCode).toBe(400)

    const second = await app.inject({
      method: 'POST',
      url: '/v1/devices/pair',
      payload: { code: '123456' },
      remoteAddress: '10.0.0.20',
    })
    expect(second.statusCode).toBe(429)
  })
})
