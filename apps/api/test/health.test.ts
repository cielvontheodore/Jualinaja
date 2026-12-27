import { afterAll, beforeAll, describe, expect, it } from 'vitest'

process.env.BETTER_AUTH_SECRET ??= 'test-secret-at-least-32-characters-long'

const { buildApp } = await import('../src/app.ts')

describe('health & header keamanan', () => {
  let app: ReturnType<typeof buildApp>

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  afterAll(async () => {
    await app.close()
  })

  it('menyediakan metrik sync dan header keamanan', async () => {
    const response = await app.inject({ method: 'GET', url: '/health/metrics' })
    expect(response.statusCode).toBe(200)
    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(response.headers['x-frame-options']).toBe('DENY')
    expect(response.headers['referrer-policy']).toBe('strict-origin-when-cross-origin')
    expect(response.json()).toMatchObject({
      status: 'ok',
      service: 'jualinaja-api',
      pushRequests: expect.any(Number),
      mutationsApplied: expect.any(Number),
      pullRequests: expect.any(Number),
      activeStreamConnections: expect.any(Number),
    })
  })
})
