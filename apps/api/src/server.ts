import Fastify from 'fastify'

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? 'info',
  },
})

app.get('/health/live', async () => ({
  status: 'ok',
  service: 'jualinaja-api',
}))

app.get('/health/ready', async () => ({
  status: 'ok',
  checks: {
    // Database dan storage ditambahkan di F4.
    api: 'ok',
  },
}))

app.get('/v1/meta', async () => ({
  name: 'Jualinaja',
  version: '0.0.0',
  stage: 'F0',
}))

const port = Number(process.env.PORT ?? 3000)
const host = process.env.HOST ?? '0.0.0.0'

try {
  await app.listen({ port, host })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
