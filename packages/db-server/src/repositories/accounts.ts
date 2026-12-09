import { uuidv7 } from '@jualinaja/core'
import { and, eq, isNull } from 'drizzle-orm'
import type { ServerOrm } from '../database.ts'
import { businesses, memberships, outlets, taxRates, users } from '../schema.ts'

export interface OwnerContext {
  readonly userId: string
  readonly businessId: string
  readonly outletId: string | null
  readonly role: 'owner' | 'admin' | 'cashier' | 'viewer'
}

export interface OnboardOwnerInput {
  readonly authUserId: string
  readonly name: string
  readonly email: string
  readonly businessName: string
  readonly outletCode: string
  readonly outletName: string
  readonly now?: number
}

export async function getOwnerContext(
  orm: ServerOrm,
  authUserId: string,
): Promise<OwnerContext | null> {
  const [membership] = await orm
    .select({
      userId: memberships.userId,
      businessId: memberships.businessId,
      role: memberships.role,
    })
    .from(memberships)
    .where(eq(memberships.userId, authUserId))
    .limit(1)

  if (!membership) return null

  const [outlet] = await orm
    .select({ id: outlets.id })
    .from(outlets)
    .where(
      and(
        eq(outlets.businessId, membership.businessId),
        eq(outlets.isActive, true),
        isNull(outlets.deletedAt),
      ),
    )
    .limit(1)

  return {
    userId: membership.userId,
    businessId: membership.businessId,
    outletId: outlet?.id ?? null,
    role: membership.role,
  }
}

export async function getOutletBusinessId(
  orm: ServerOrm,
  outletId: string,
): Promise<string | null> {
  const [outlet] = await orm
    .select({ businessId: outlets.businessId })
    .from(outlets)
    .where(and(eq(outlets.id, outletId), isNull(outlets.deletedAt)))
    .limit(1)
  return outlet?.businessId ?? null
}

/** Buat bisnis/outlet/user domain pertama untuk owner yang baru register. Idempotent. */
export async function onboardOwner(
  orm: ServerOrm,
  input: OnboardOwnerInput,
): Promise<OwnerContext> {
  const existing = await getOwnerContext(orm, input.authUserId)
  if (existing) return existing

  const now = input.now ?? Date.now()
  const businessId = uuidv7(now)
  const outletId = uuidv7(now + 1)

  return orm.transaction(async (tx) => {
    await tx.insert(businesses).values({
      id: businessId,
      name: input.businessName,
      currency: 'IDR',
      timezone: 'Asia/Jakarta',
      createdAt: now,
      updatedAt: now,
    })

    await tx.insert(outlets).values({
      id: outletId,
      businessId,
      code: input.outletCode,
      name: input.outletName,
      address: null,
      phone: null,
      taxMode: 'inclusive',
      serviceChargeBps: 0,
      roundingTo: 100,
      receiptSettings: {},
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })

    await tx.insert(taxRates).values({
      id: uuidv7(now + 3),
      businessId,
      name: 'Pajak',
      rateBps: 0,
      isInclusive: true,
      isDefault: true,
      version: 1,
      createdAt: now,
      updatedAt: now,
    })

    await tx
      .insert(users)
      .values({
        id: input.authUserId,
        name: input.name,
        email: input.email,
        phone: null,
        passwordHash: null,
        pinHash: null,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()

    await tx.insert(memberships).values({
      id: uuidv7(now + 2),
      userId: input.authUserId,
      businessId,
      role: 'owner',
      outletScope: 'all',
      createdAt: now,
      updatedAt: now,
    })

    return {
      userId: input.authUserId,
      businessId,
      outletId,
      role: 'owner' as const,
    }
  })
}
