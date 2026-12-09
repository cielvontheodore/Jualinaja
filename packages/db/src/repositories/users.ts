import { uuidv7 } from '@jualinaja/core'
import { and, asc, eq, isNull } from 'drizzle-orm'
import type { Database } from '../database.ts'
import { memberships, users } from '../schema.ts'
import { writeAudit } from './audit.ts'

export type LocalRole = 'owner' | 'admin' | 'cashier' | 'viewer'

export interface LocalUser {
  readonly id: string
  readonly name: string
  readonly email: string | null
  readonly phone: string | null
  readonly status: 'active' | 'disabled'
  readonly role: LocalRole | null
  readonly hasPin: boolean
  readonly createdAt: number
}

export async function listLocalUsers(database: Database, businessId: string): Promise<LocalUser[]> {
  const rows = await database.orm
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      status: users.status,
      pinHash: users.pinHash,
      createdAt: users.createdAt,
      role: memberships.role,
    })
    .from(users)
    .leftJoin(
      memberships,
      and(eq(memberships.userId, users.id), eq(memberships.businessId, businessId)),
    )
    .where(isNull(users.deletedAt))
    .orderBy(asc(users.name))

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    status: row.status,
    role: row.role ?? null,
    hasPin: Boolean(row.pinHash),
    createdAt: row.createdAt,
  }))
}

export interface CreateLocalUserInput {
  readonly businessId: string
  readonly name: string
  readonly email?: string | null
  readonly phone?: string | null
  readonly role: LocalRole
  readonly pinHash: string
  readonly actorUserId?: string | null
  readonly now?: number
}

export async function createLocalUser(
  database: Database,
  input: CreateLocalUserInput,
): Promise<string> {
  const name = input.name.trim()
  if (name.length === 0) throw new Error('Nama pengguna wajib diisi')
  if (!input.pinHash.startsWith('pbkdf2$')) throw new Error('PIN belum di-hash')

  const now = input.now ?? Date.now()
  const id = uuidv7(now)

  await database.transaction(async (tx) => {
    await tx.orm.insert(users).values({
      id,
      name,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      passwordHash: null,
      pinHash: input.pinHash,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    })

    await tx.orm.insert(memberships).values({
      id: uuidv7(now + 1),
      userId: id,
      businessId: input.businessId,
      role: input.role,
      outletScope: 'all',
      createdAt: now,
      updatedAt: now,
    })

    await writeAudit(tx.orm, {
      businessId: input.businessId,
      userId: input.actorUserId ?? null,
      action: 'user.create',
      entity: 'user',
      entityId: id,
      detail: { name, role: input.role },
      now,
    })
  })

  return id
}

export async function updateLocalUserPin(
  database: Database,
  input: {
    userId: string
    pinHash: string
    businessId: string
    actorUserId?: string | null
    now?: number
  },
): Promise<void> {
  if (!input.pinHash.startsWith('pbkdf2$')) throw new Error('PIN belum di-hash')
  const now = input.now ?? Date.now()
  await database.transaction(async (tx) => {
    await tx.orm
      .update(users)
      .set({ pinHash: input.pinHash, updatedAt: now })
      .where(eq(users.id, input.userId))
    await writeAudit(tx.orm, {
      businessId: input.businessId,
      userId: input.actorUserId ?? null,
      action: 'user.pin',
      entity: 'user',
      entityId: input.userId,
      detail: null,
      now,
    })
  })
}

export async function getLocalUserPin(database: Database, userId: string): Promise<string | null> {
  const [row] = await database.orm
    .select({ pinHash: users.pinHash })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  return row?.pinHash ?? null
}

export async function deactivateLocalUser(
  database: Database,
  input: { userId: string; businessId: string; actorUserId?: string | null; now?: number },
): Promise<void> {
  const now = input.now ?? Date.now()
  await database.transaction(async (tx) => {
    await tx.orm
      .update(users)
      .set({ status: 'disabled', deletedAt: now, updatedAt: now })
      .where(eq(users.id, input.userId))
    await writeAudit(tx.orm, {
      businessId: input.businessId,
      userId: input.actorUserId ?? null,
      action: 'user.disable',
      entity: 'user',
      entityId: input.userId,
      detail: null,
      now,
    })
  })
}

export async function countOwners(database: Database, businessId: string): Promise<number> {
  const rows = await database.orm
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.businessId, businessId), eq(memberships.role, 'owner')))
  return rows.length
}
