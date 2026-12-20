import type Stripe from "stripe";
import { beforeEach, describe, expect, it } from "vitest";
import type { VisionResult } from "@/lib/grading/measurements";
import { db } from "@/server/db";
import { handleStripeEvent } from "@/server/services/billing";
import { accuracy, cardView, createCard, getImage, reanalyze, recordOutcome, setPrices, updateCard } from "@/server/services/cards";
import { addCard, createSubmission, setStatus, submissionView } from "@/server/services/submissions";
import { makeUser, resetDb } from "./helpers";

beforeEach(resetDb);

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);

const side = (lr: number, tb: number) => ({
  cardFound: true,
  quality: { blurScore: 400, glareRatio: 0, cardWidthPx: 1000, issues: [] as never[] },
  centering: { leftMm: 3, rightMm: 3, topMm: 3, bottomMm: 3, lr, tb },
  wear: { reliable: true, corners: { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 }, edges: { top: 0, bottom: 0, left: 0, right: 0 } },
});
const gem: VisionResult = { modelVersion: "cv-test", front: side(0.52, 0.51), back: side(0.6, 0.55) };
const visionOk = async () => gem;

const input = { name: "Charizard", setName: "Base Set", number: "4/102", rawValueCents: 30000 };

describe("analysis credits", () => {
  it("gives 3 free analyses, spends one per analysis and refuses at zero", async () => {
    const u = await makeUser();
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).credits).toBe(3);
    for (let i = 0; i < 3; i++) await createCard(u.id, input, { front: PNG, back: PNG }, visionOk);
    await expect(createCard(u.id, input, { front: PNG, back: null }, visionOk)).rejects.toMatchObject({ code: "PLAN_LIMIT" });
    expect(await db.card.count()).toBe(3); // the refused card was not kept
    const ledger = await db.creditEntry.groupBy({ by: ["reason"], _sum: { delta: true } });
    expect(Object.fromEntries(ledger.map((l) => [l.reason, l._sum.delta]))).toEqual({ SIGNUP_BONUS: 3, ANALYSIS: -3 });
  });

  it("refunds when the worker fails or finds no card", async () => {
    const u = await makeUser();
    const down = async (): Promise<VisionResult> => {
      throw new Error("ECONNREFUSED");
    };
    await expect(createCard(u.id, input, { front: PNG, back: null }, down)).rejects.toThrow();
    const noCard = async (): Promise<VisionResult> => ({ modelVersion: "cv-test", front: { cardFound: false, quality: null, centering: null, wear: null }, back: null });
    await expect(createCard(u.id, input, { front: PNG, back: null }, noCard)).rejects.toMatchObject({ code: "VALIDATION" });
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).credits).toBe(3);
    expect(await db.card.count()).toBe(0);
  });

  it("never lets concurrent analyses overspend", async () => {
    const u = await makeUser();
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => createCard(u.id, input, { front: PNG, back: null }, visionOk)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).credits).toBe(0);
  });

  it("rejects files that are not images", async () => {
    const u = await makeUser();
    await expect(createCard(u.id, input, { front: Buffer.from("%PDF-1.4"), back: null }, visionOk)).rejects.toMatchObject({ code: "VALIDATION" });
  });
});

describe("decision view", () => {
  it("asks for prices, then recommends the best company once prices are known", async () => {
    const u = await makeUser();
    const card = await createCard(u.id, input, { front: PNG, back: PNG }, visionOk);
    let v = await cardView(u.id, card.id);
    expect(v.companies!.PSA.estimate.mostLikely).toBe(10);
    expect(v.companies!.PSA.ev.recommendation).toBe("NEED_PRICES");
    expect(v.best).toBeNull();

    await setPrices(u.id, card.id, [
      { company: "PSA", grade: 10, valueCents: 500000 },
      { company: "PSA", grade: 9, valueCents: 120000 },
      { company: "PSA", grade: 8, valueCents: 60000 },
      { company: "BGS", grade: 9, valueCents: 90000 },
    ]);
    v = await cardView(u.id, card.id);
    expect(v.best?.company).toBe("PSA");
    expect(v.best?.recommendation).toBe("SUBMIT");
    // Declared value of a likely PSA 10 needs a higher tier than the bulk one.
    expect(v.best?.tier?.id).not.toBe("value-bulk");

    await setPrices(u.id, card.id, [{ company: "PSA", grade: 8, valueCents: null }]);
    expect(await db.gradedPrice.count({ where: { cardId: card.id } })).toBe(3);
  });

  it("reflects reported defects without a new analysis", async () => {
    const u = await makeUser();
    const card = await createCard(u.id, input, { front: PNG, back: PNG }, visionOk);
    await updateCard(u.id, card.id, { ...input, crease: true });
    expect((await cardView(u.id, card.id)).companies!.PSA.estimate.mostLikely).toBe(5);
  });

  it("re-analyses with new photos and keeps the latest measurements", async () => {
    const u = await makeUser();
    const card = await createCard(u.id, input, { front: PNG, back: PNG }, visionOk);
    const offCentre: VisionResult = { ...gem, front: side(0.68, 0.52) };
    await reanalyze(u.id, card.id, { front: PNG, back: PNG }, async () => offCentre);
    expect((await cardView(u.id, card.id)).companies!.PSA.estimate.mostLikely).toBe(7);
    expect(await db.analysis.count({ where: { cardId: card.id } })).toBe(2);
  });

  it("keeps cards and photos private", async () => {
    const owner = await makeUser("owner");
    const other = await makeUser("other");
    const card = await createCard(owner.id, input, { front: PNG, back: null }, visionOk);
    await expect(cardView(other.id, card.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const key = (await db.cardImage.findFirstOrThrow({ where: { cardId: card.id } })).storageKey;
    expect(await getImage(owner.id, key)).toEqual(PNG);
    await expect(getImage(other.id, key)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("outcomes and accuracy", () => {
  it("stores the prediction next to the actual grade", async () => {
    const u = await makeUser();
    const a = await createCard(u.id, input, { front: PNG, back: PNG }, visionOk);
    const b = await createCard(u.id, input, { front: PNG, back: PNG }, visionOk);
    await recordOutcome(u.id, a.id, { company: "PSA", grade: 10, certNumber: "12345678" });
    await recordOutcome(u.id, b.id, { company: "PSA", grade: 8 });
    expect(await accuracy(u.id)).toEqual({ n: 2, exact: 0.5, withinOne: 0.5, meanError: -1 });
  });
});

describe("batch submissions", () => {
  it("shares shipping across cards and follows the status lifecycle", async () => {
    await db.user.updateMany({ data: {} });
    const u = await makeUser();
    await db.user.update({ where: { id: u.id }, data: { credits: 10 } });
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      const c = await createCard(u.id, { ...input, rawValueCents: 3000 }, { front: PNG, back: PNG }, visionOk);
      await setPrices(u.id, c.id, [
        { company: "PSA", grade: 10, valueCents: 15000 },
        { company: "PSA", grade: 9, valueCents: 6000 },
      ]);
      ids.push(c.id);
    }
    const s = await createSubmission(u.id, { name: "Spring box", company: "PSA", shipmentCents: 6000 });
    await expect(setStatus(u.id, s.id, "SENT")).rejects.toMatchObject({ code: "VALIDATION" });
    for (const id of ids) await addCard(u.id, s.id, id);
    const view = await submissionView(u.id, s.id);
    expect(view.batch.shippingPerCardCents).toBe(1500);
    expect(view.batch.results).toHaveLength(4);
    await setStatus(u.id, s.id, "SENT");
    await expect(addCard(u.id, s.id, ids[0]!)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(setStatus(u.id, s.id, "SENT")).rejects.toMatchObject({ code: "VALIDATION" });
    await setStatus(u.id, s.id, "RETURNED");
  });
});

describe("Stripe credit packs", () => {
  it("credits a paid pack exactly once", async () => {
    const u = await makeUser();
    const evt = (id: string, status = "paid") =>
      ({ id, type: "checkout.session.completed", data: { object: { id: "cs_1", payment_status: status, metadata: { userId: u.id, pack: "PACK_50" } } } }) as unknown as Stripe.Event;
    await handleStripeEvent(evt("e0", "unpaid"));
    await handleStripeEvent(evt("e1"));
    await handleStripeEvent(evt("e1"));
    await handleStripeEvent(evt("e2")); // same checkout session, different event id
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).credits).toBe(53);
  });
});
