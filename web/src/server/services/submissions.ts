import { z } from "zod";
import { COMPANIES, type CompanyId, type Grade } from "@/lib/grading/companies";
import { evaluateBatch, type CostSettings } from "@/lib/grading/ev";
import { db } from "../db";
import { AppError, notFound } from "../errors";
import { cardView } from "./cards";

export const submissionSchema = z.object({
  name: z.string().trim().min(1).max(80),
  company: z.enum(["PSA", "BGS", "CGC", "SGC"]),
  tierId: z
    .string()
    .transform((v) => v || null)
    .nullable()
    .optional(),
  shipmentCents: z.number().int().min(0).max(1_000_000),
});

export async function createSubmission(userId: string, input: z.input<typeof submissionSchema>) {
  const data = submissionSchema.parse(input);
  if (data.tierId && !COMPANIES[data.company].tiers.some((t) => t.id === data.tierId)) throw new AppError("VALIDATION", "Unknown service tier");
  return db.submission.create({ data: { ...data, userId } });
}

async function owned(userId: string, submissionId: string) {
  const s = await db.submission.findFirst({ where: { id: submissionId, userId }, include: { cards: true } });
  if (!s) throw notFound("Submission");
  return s;
}

export async function addCard(userId: string, submissionId: string, cardId: string) {
  const s = await owned(userId, submissionId);
  if (s.status !== "DRAFT") throw new AppError("VALIDATION", "This submission has already been sent");
  if (!(await db.card.findFirst({ where: { id: cardId, userId } }))) throw notFound("Card");
  await db.submissionCard.upsert({ where: { submissionId_cardId: { submissionId, cardId } }, create: { submissionId, cardId }, update: {} });
}

export async function removeCard(userId: string, submissionId: string, cardId: string) {
  const s = await owned(userId, submissionId);
  if (s.status !== "DRAFT") throw new AppError("VALIDATION", "This submission has already been sent");
  await db.submissionCard.deleteMany({ where: { submissionId, cardId } });
}

export async function setStatus(userId: string, submissionId: string, status: "SENT" | "RETURNED") {
  const s = await owned(userId, submissionId);
  const order = ["DRAFT", "SENT", "RETURNED"];
  if (order.indexOf(status) !== order.indexOf(s.status) + 1) throw new AppError("VALIDATION", `Cannot go from ${s.status} to ${status}`);
  if (status === "SENT" && s.cards.length === 0) throw new AppError("VALIDATION", "Add cards before sending");
  return db.submission.update({ where: { id: submissionId }, data: { status, ...(status === "SENT" ? { sentAt: new Date() } : { returnedAt: new Date() }) } });
}

/**
 * Batch decision: the shipment cost is shared, so the view tells which cards are worth
 * including and what the whole box is expected to earn.
 */
export async function submissionView(userId: string, submissionId: string) {
  const s = await owned(userId, submissionId);
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const views = await Promise.all(s.cards.map((c) => cardView(userId, c.cardId)));
  const company = s.company as CompanyId;
  const costs: CostSettings = { sellFeeRate: user.sellFeeRate, shippingPerCardCents: 0, minGainCents: user.minGainCents, minRoi: 0.25 };
  const analysed = views.filter((v) => v.companies);
  const batch = evaluateBatch(
    company,
    analysed.map((v) => ({
      id: v.card.id,
      distribution: v.companies![company].estimate.distribution,
      prices: { rawCents: v.card.rawValueCents ?? 0, graded: v.companies![company].prices as Partial<Record<Grade, number>> },
    })),
    s.shipmentCents,
    costs,
    s.tierId ?? undefined,
  );
  return { submission: s, cards: views, batch };
}

export async function listSubmissions(userId: string) {
  return db.submission.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, include: { _count: { select: { cards: true } } } });
}
