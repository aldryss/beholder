import type { Prisma } from "@prisma/client";

/** Bump the public content version so clients and caches refresh. Call inside every content mutation. */
export function touch(tx: Prisma.TransactionClient, eventId: string) {
  return tx.event.update({ where: { id: eventId }, data: { contentVersion: { increment: 1 } }, select: { contentVersion: true } });
}
