import type { CreditReason, Prisma } from "@prisma/client";
import { db } from "../db";
import { AppError } from "../errors";

export const SIGNUP_CREDITS = 3;

/** Record a ledger entry and update the cached balance in the same transaction. */
export async function grant(tx: Prisma.TransactionClient, userId: string, delta: number, reason: CreditReason, extra: { stripeSessionId?: string; analysisId?: string } = {}) {
  await tx.creditEntry.create({ data: { userId, delta, reason, ...extra } });
  await tx.user.update({ where: { id: userId }, data: { credits: { increment: delta } } });
}

/**
 * Spend one credit atomically. The conditional update makes concurrent spends safe:
 * the balance can never go negative.
 */
export async function spendOne(userId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({ where: { id: userId, credits: { gte: 1 } }, data: { credits: { decrement: 1 } } });
    if (count === 0) throw new AppError("PLAN_LIMIT", "You have no analysis credits left. Buy a pack to continue.");
    await tx.creditEntry.create({ data: { userId, delta: -1, reason: "ANALYSIS" } });
  });
}

export async function refundOne(userId: string): Promise<void> {
  await db.$transaction((tx) => grant(tx, userId, 1, "REFUND"));
}

export const PACKS = {
  PACK_10: { credits: 10, label: "10 analyses", priceLabel: "$9" },
  PACK_50: { credits: 50, label: "50 analyses", priceLabel: "$35" },
  PACK_250: { credits: 250, label: "250 analyses", priceLabel: "$129" },
} as const;
export type PackId = keyof typeof PACKS;
