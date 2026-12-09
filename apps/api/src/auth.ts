import { authAccounts, authSessions, authUsers, authVerifications } from '@jualinaja/db-server'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { bearer } from 'better-auth/plugins'
import { getServerDatabase } from './db.ts'

const DEV_SECRET = 'jualinaja-dev-secret-change-me-at-least-32-characters'

export const auth = betterAuth({
  database: drizzleAdapter(getServerDatabase().orm, {
    provider: 'pg',
    schema: {
      user: authUsers,
      session: authSessions,
      account: authAccounts,
      verification: authVerifications,
    },
  }),
  secret: process.env.BETTER_AUTH_SECRET ?? DEV_SECRET,
  baseURL: process.env.BETTER_AUTH_URL ?? 'http://localhost:3000',
  trustedOrigins: [process.env.APP_ORIGIN ?? 'http://localhost:5173'],
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  rateLimit: {
    enabled: false,
  },
  plugins: [bearer()],
})

export interface AuthUser {
  readonly id: string
  readonly name: string
  readonly email: string
  readonly emailVerified: boolean
}

export interface AuthSession {
  readonly user: AuthUser
  readonly token: string
  readonly expiresAt: Date
}

export function toWebHeaders(headers: Record<string, string | string[] | undefined>): Headers {
  const result = new Headers()
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) continue
    if (Array.isArray(value)) {
      for (const item of value) result.append(key, item)
    } else {
      result.set(key, value)
    }
  }
  return result
}

export async function getAuthSession(
  headers: Record<string, string | string[] | undefined>,
): Promise<AuthSession | null> {
  const result = await auth.api.getSession({ headers: toWebHeaders(headers) })
  if (!result) return null
  return {
    user: {
      id: result.user.id,
      name: result.user.name,
      email: result.user.email,
      emailVerified: result.user.emailVerified,
    },
    token: result.session.token,
    expiresAt: result.session.expiresAt,
  }
}

export function bearerToken(headers: Record<string, string | string[] | undefined>): string | null {
  const header = headers.authorization
  const value = Array.isArray(header) ? header[0] : header
  if (!value) return null
  const match = /^Bearer\s+(.+)$/i.exec(value.trim())
  return match?.[1]?.trim() || null
}

export function authErrorStatus(error: unknown): number {
  if (error && typeof error === 'object') {
    const candidate = error as { statusCode?: number; status?: number }
    if (typeof candidate.statusCode === 'number') return candidate.statusCode
    if (typeof candidate.status === 'number') return candidate.status
  }
  return 400
}

export function authErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message
  return 'Autentikasi gagal'
}
