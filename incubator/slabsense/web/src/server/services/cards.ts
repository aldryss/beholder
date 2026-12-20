import { z } from "zod";
import { COMPANY_IDS, GRADES, type CompanyId, type Grade } from "@/lib/grading/companies";
import { bestOption, evaluate, type CostSettings, type EvResult, type PriceInput } from "@/lib/grading/ev";
import { visionResultSchema, type SelfReport, type VisionResult } from "@/lib/grading/measurements";
import { estimateGrade, MODEL_VERSION, type GradeEstimate } from "@/lib/grading/model";
import { db } from "../db";
import { AppError, notFound } from "../errors";
import { localStorage, sniffImage } from "../storage";
import { refundOne, spendOne } from "./credits";
import { httpVisionClient, type VisionClient } from "./vision";

export const MAX_PHOTO_BYTES = 12 * 1024 * 1024;

const cents = z.number().int().min(0).max(100_000_000);

export const cardSchema = z.object({
  name: z.string().trim().min(1).max(120),
  setName: z
    .string()
    .trim()
    .max(120)
    .transform((v) => v || null)
    .nullable()
    .optional(),
  number: z
    .string()
    .trim()
    .max(30)
    .transform((v) => v || null)
    .nullable()
    .optional(),
  rawValueCents: cents.nullable().optional(),
});

function checkPhoto(data: Buffer | null, label: string) {
  if (!data) return;
  if (data.length > MAX_PHOTO_BYTES) throw new AppError("VALIDATION", `${label} photo is larger than 12 MB`);
  if (!sniffImage(data)) throw new AppError("VALIDATION", `${label} photo must be a JPEG, PNG or WebP image`);
}

async function ownedCard(userId: string, cardId: string) {
  const card = await db.card.findFirst({ where: { id: cardId, userId } });
  if (!card) throw notFound("Card");
  return card;
}

/**
 * Run the vision worker on a card's photos, spending one credit.
 * The credit is refunded when the worker fails or finds no card in the front photo.
 */
async function analyze(userId: string, cardId: string, front: Buffer, back: Buffer | null, vision: VisionClient) {
  await spendOne(userId);
  let result: VisionResult;
  try {
    result = await vision(front, back);
  } catch (e) {
    await refundOne(userId);
    throw e;
  }
  if (!result.front.cardFound) {
    await refundOne(userId);
    throw new AppError("VALIDATION", "No card found on the front photo. Lay the card flat on a dark, plain background and retry (credit refunded).");
  }
  return db.analysis.create({ data: { cardId, visionVersion: result.modelVersion, measurements: result } });
}

export async function createCard(
  userId: string,
  input: z.input<typeof cardSchema>,
  photos: { front: Buffer; back: Buffer | null },
  vision: VisionClient = httpVisionClient,
) {
  const data = cardSchema.parse(input);
  checkPhoto(photos.front, "Front");
  checkPhoto(photos.back, "Back");
  const card = await db.card.create({ data: { ...data, userId } });
  try {
    const keys = await Promise.all([localStorage.put(photos.front, sniffImage(photos.front)!), photos.back ? localStorage.put(photos.back, sniffImage(photos.back)!) : null]);
    await db.cardImage.create({ data: { cardId: card.id, side: "FRONT", storageKey: keys[0] } });
    if (keys[1]) await db.cardImage.create({ data: { cardId: card.id, side: "BACK", storageKey: keys[1] } });
    await analyze(userId, card.id, photos.front, photos.back, vision);
  } catch (e) {
    // Do not leave a card without analysis behind a failed upload.
    await db.card.delete({ where: { id: card.id } });
    throw e;
  }
  return card;
}

/** New photos for an existing card (e.g. better lighting): new analysis, one credit. */
export async function reanalyze(userId: string, cardId: string, photos: { front: Buffer; back: Buffer | null }, vision: VisionClient = httpVisionClient) {
  await ownedCard(userId, cardId);
  checkPhoto(photos.front, "Front");
  checkPhoto(photos.back, "Back");
  const analysis = await analyze(userId, cardId, photos.front, photos.back, vision);
  await db.cardImage.deleteMany({ where: { cardId } });
  await db.cardImage.create({ data: { cardId, side: "FRONT", storageKey: await localStorage.put(photos.front, sniffImage(photos.front)!) } });
  if (photos.back) await db.cardImage.create({ data: { cardId, side: "BACK", storageKey: await localStorage.put(photos.back, sniffImage(photos.back)!) } });
  return analysis;
}

export async function updateCard(userId: string, cardId: string, input: z.input<typeof cardSchema> & Partial<SelfReport>) {
  await ownedCard(userId, cardId);
  const data = cardSchema.parse(input);
  return db.card.update({
    where: { id: cardId },
    data: {
      ...data,
      crease: input.crease ?? false,
      surfaceScratches: input.surfaceScratches ?? false,
      printLines: input.printLines ?? false,
      stainsOrDents: input.stainsOrDents ?? false,
    },
  });
}

export const pricesSchema = z.array(z.object({ company: z.enum(["PSA", "BGS", "CGC", "SGC"]), grade: z.number().int().min(1).max(10), valueCents: cents.nullable() }));

/** Upsert graded prices; a null value removes the price. */
export async function setPrices(userId: string, cardId: string, input: z.input<typeof pricesSchema>) {
  await ownedCard(userId, cardId);
  const rows = pricesSchema.parse(input);
  await db.$transaction(
    rows.map((r) =>
      r.valueCents === null
        ? db.gradedPrice.deleteMany({ where: { cardId, company: r.company, grade: r.grade } })
        : db.gradedPrice.upsert({
            where: { cardId_company_grade: { cardId, company: r.company, grade: r.grade } },
            create: { cardId, company: r.company, grade: r.grade, valueCents: r.valueCents },
            update: { valueCents: r.valueCents, source: "manual" },
          }),
    ),
  );
}

export interface CompanyView {
  estimate: GradeEstimate;
  ev: EvResult;
  prices: Partial<Record<Grade, number>>;
}

export interface CardView {
  card: Awaited<ReturnType<typeof ownedCard>> & { images: Array<{ side: "FRONT" | "BACK"; storageKey: string }> };
  measurements: VisionResult | null;
  analyzedAt: Date | null;
  companies: Record<CompanyId, CompanyView> | null;
  best: EvResult | null;
  outcomes: Array<{ company: CompanyId; grade: number; predictedGrade: number | null; createdAt: Date }>;
  modelVersion: string;
}

function selfReport(card: { crease: boolean; surfaceScratches: boolean; printLines: boolean; stainsOrDents: boolean }): SelfReport {
  return { crease: card.crease, surfaceScratches: card.surfaceScratches, printLines: card.printLines, stainsOrDents: card.stainsOrDents };
}

/**
 * Full decision view of a card. Estimates are recomputed from stored measurements with the
 * current model, so model improvements apply to every past analysis for free.
 */
export async function cardView(userId: string, cardId: string): Promise<CardView> {
  const card = await db.card.findFirst({
    where: { id: cardId, userId },
    include: {
      images: { select: { side: true, storageKey: true } },
      analyses: { orderBy: { createdAt: "desc" }, take: 1 },
      prices: true,
      outcomes: { orderBy: { createdAt: "desc" } },
      user: { select: { sellFeeRate: true, shippingPerCardCents: true, minGainCents: true } },
    },
  });
  if (!card) throw notFound("Card");
  const analysis = card.analyses[0];
  const measurements = analysis ? visionResultSchema.parse(analysis.measurements) : null;
  const costs: CostSettings = { sellFeeRate: card.user.sellFeeRate, shippingPerCardCents: card.user.shippingPerCardCents, minGainCents: card.user.minGainCents, minRoi: 0.25 };

  let companies: CardView["companies"] = null;
  if (measurements) {
    companies = {} as Record<CompanyId, CompanyView>;
    for (const company of COMPANY_IDS) {
      const prices: Partial<Record<Grade, number>> = {};
      for (const p of card.prices.filter((x) => x.company === company)) prices[p.grade as Grade] = p.valueCents;
      const estimate = estimateGrade(measurements, selfReport(card), company);
      const priceInput: PriceInput = { rawCents: card.rawValueCents ?? 0, graded: prices };
      companies[company] = { estimate, prices, ev: evaluate(company, estimate.distribution, priceInput, costs) };
    }
  }
  const { analyses: _a, prices: _p, outcomes, user: _u, ...rest } = card;
  return {
    card: rest,
    measurements,
    analyzedAt: analysis?.createdAt ?? null,
    companies,
    best: companies ? bestOption(Object.values(companies).map((c) => c.ev)) : null,
    outcomes: outcomes.map((o) => ({ company: o.company, grade: o.grade, predictedGrade: o.predictedGrade, createdAt: o.createdAt })),
    modelVersion: MODEL_VERSION,
  };
}

export async function listCards(userId: string) {
  const cards = await db.card.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { id: true } });
  return Promise.all(cards.map((c) => cardView(userId, c.id)));
}

/** Record the grade actually received. Stores the current prediction for accuracy stats. */
export async function recordOutcome(userId: string, cardId: string, input: { company: CompanyId; grade: number; certNumber?: string }) {
  const view = await cardView(userId, cardId);
  const data = z
    .object({ company: z.enum(["PSA", "BGS", "CGC", "SGC"]), grade: z.number().int().min(1).max(10), certNumber: z.string().trim().max(40).optional() })
    .parse(input);
  return db.outcome.create({
    data: {
      cardId,
      company: data.company,
      grade: data.grade,
      certNumber: data.certNumber || null,
      predictedGrade: view.companies?.[data.company].estimate.mostLikely ?? null,
      modelVersion: MODEL_VERSION,
    },
  });
}

/** How good the predictions have been for this user (and globally, for opted-in users in V1). */
export async function accuracy(userId: string) {
  const rows = await db.outcome.findMany({ where: { card: { userId }, predictedGrade: { not: null } }, select: { grade: true, predictedGrade: true, company: true } });
  const n = rows.length;
  if (n === 0) return { n: 0, exact: 0, withinOne: 0, meanError: 0 };
  const diffs = rows.map((r) => r.grade - r.predictedGrade!);
  return {
    n,
    exact: diffs.filter((d) => d === 0).length / n,
    withinOne: diffs.filter((d) => Math.abs(d) <= 1).length / n,
    /** Positive: actual grades are better than predicted (model too pessimistic). */
    meanError: diffs.reduce((a, b) => a + b, 0) / n,
  };
}

export async function deleteCard(userId: string, cardId: string) {
  await ownedCard(userId, cardId);
  await db.card.delete({ where: { id: cardId } });
}

export async function getImage(userId: string, storageKey: string) {
  const img = await db.cardImage.findFirst({ where: { storageKey, card: { userId } } });
  if (!img) throw notFound("Image");
  return localStorage.get(storageKey);
}

export { GRADES };
