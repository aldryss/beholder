import type Stripe from "stripe";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { handleStripeEvent } from "@/server/services/billing";
import { acceptInvite, createInvite, previewInvite, revokeInvite } from "@/server/services/invites";
import { saveTranslation, setScreenshot, importSource, getScreenshot } from "@/server/services/strings";
import { authenticateApiToken, createApiToken, revokeApiToken } from "@/server/services/tokens";
import { json, makeProject, makeUser, resetDb, setPlan } from "./helpers";

beforeEach(resetDb);

describe("invites", () => {
  it("lets volunteers join with the invite's role and locales", async () => {
    const owner = await makeUser("maya");
    const lukas = await makeUser("lukas");
    const p = await makeProject(owner.id);
    const { token, url } = await createInvite(p.slug, owner.id, { role: "TRANSLATOR", locales: ["de"] });
    expect(url).toContain(`/invite/${token}`);
    expect(await previewInvite(token)).toMatchObject({ projectName: "My Game", role: "TRANSLATOR", locales: ["de"] });

    expect(await acceptInvite(token, lukas.id)).toEqual({ slug: p.slug, alreadyMember: false });
    expect(await acceptInvite(token, lukas.id)).toEqual({ slug: p.slug, alreadyMember: true });
    const m = await db.membership.findFirstOrThrow({ where: { userId: lukas.id } });
    expect(m).toMatchObject({ role: "TRANSLATOR", locales: ["de"] });
  });

  it("refuses locales outside the project, revoked and exhausted invites", async () => {
    const owner = await makeUser("maya");
    const p = await makeProject(owner.id);
    await expect(createInvite(p.slug, owner.id, { role: "TRANSLATOR", locales: ["ja"] })).rejects.toMatchObject({ code: "VALIDATION" });

    const once = await createInvite(p.slug, owner.id, { role: "TRANSLATOR", maxUses: 1 });
    await acceptInvite(once.token, (await makeUser("a")).id);
    await expect(acceptInvite(once.token, (await makeUser("b")).id)).rejects.toMatchObject({ code: "NOT_FOUND" });

    const revoked = await createInvite(p.slug, owner.id, { role: "REVIEWER" });
    const inv = await db.invite.findFirstOrThrow({ where: { projectId: p.id, role: "REVIEWER" } });
    await revokeInvite(p.slug, owner.id, inv.id);
    await expect(previewInvite(revoked.token)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("enforces the Free member limit", async () => {
    const owner = await makeUser("maya");
    const p = await makeProject(owner.id);
    const { token } = await createInvite(p.slug, owner.id, { role: "TRANSLATOR" });
    for (let i = 0; i < 4; i++) await acceptInvite(token, (await makeUser(`v${i}`)).id);
    await expect(acceptInvite(token, (await makeUser("extra")).id)).rejects.toMatchObject({ code: "PLAN_LIMIT" });
  });
});

describe("API tokens", () => {
  it("requires a paid plan, matches the project and respects write scope", async () => {
    const owner = await makeUser("maya");
    const p = await makeProject(owner.id);
    const other = await makeProject(owner.id);
    await expect(createApiToken(p.slug, owner.id, { name: "CI", canWrite: false })).rejects.toMatchObject({ code: "PLAN_LIMIT" });

    await setPlan(p.id, "INDIE");
    const { token } = await createApiToken(p.slug, owner.id, { name: "CI", canWrite: false });
    expect(token).toMatch(/^bf_/);
    await expect(authenticateApiToken(p.slug, `Bearer ${token}`, false)).resolves.toMatchObject({ targetLocales: ["de", "fr"] });
    await expect(authenticateApiToken(p.slug, `Bearer ${token}`, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(authenticateApiToken(other.slug, `Bearer ${token}`, false)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(authenticateApiToken(p.slug, null, false)).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    const row = await db.apiToken.findFirstOrThrow({ where: { projectId: p.id } });
    expect(row.tokenHash).not.toContain(token);
    await revokeApiToken(p.slug, owner.id, row.id);
    await expect(authenticateApiToken(p.slug, `Bearer ${token}`, false)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("screenshots", () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

  it("stores images for paid plans and serves them to members only", async () => {
    const owner = await makeUser("maya");
    const stranger = await makeUser("eve");
    const p = await makeProject(owner.id);
    await importSource(p.slug, owner.id, json({ play: "Play" }));
    const key = await db.stringKey.findFirstOrThrow({ where: { projectId: p.id } });

    await expect(setScreenshot(p.slug, owner.id, key.id, png)).rejects.toMatchObject({ code: "PLAN_LIMIT" });
    await setPlan(p.id, "INDIE");
    await expect(setScreenshot(p.slug, owner.id, key.id, Buffer.from("not an image"))).rejects.toMatchObject({ code: "VALIDATION" });
    const updated = await setScreenshot(p.slug, owner.id, key.id, png);
    expect(updated.screenshotKey).toMatch(/\.png$/);
    expect(await getScreenshot(p.slug, owner.id, updated.screenshotKey!)).toEqual(png);
    await expect(getScreenshot(p.slug, stranger.id, updated.screenshotKey!)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("Stripe webhooks", () => {
  it("activates, downgrades on cancel and ignores duplicates", async () => {
    process.env.STRIPE_PRICE_INDIE_MONTHLY = "price_indie_m";
    const owner = await makeUser("maya");
    const p = await makeProject(owner.id);
    const sub = (status: string) =>
      ({
        id: "sub_1",
        status,
        customer: "cus_1",
        metadata: { projectId: p.id },
        items: { data: [{ price: { id: "price_indie_m" } }] },
      }) as unknown as Stripe.Subscription;

    const completed = {
      id: "evt_1",
      type: "checkout.session.completed",
      data: { object: { client_reference_id: p.id, customer: "cus_1", subscription: "sub_1", metadata: {} } },
    } as unknown as Stripe.Event;
    await handleStripeEvent(completed, async () => sub("active"));
    expect(await db.project.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({
      plan: "INDIE",
      subscriptionStatus: "ACTIVE",
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
    });
    expect(await handleStripeEvent(completed, async () => sub("active"))).toEqual({ duplicate: true });

    // Translation still works while past due (grace period).
    const pastDue = { id: "evt_2", type: "customer.subscription.updated", data: { object: sub("past_due") } } as unknown as Stripe.Event;
    await handleStripeEvent(pastDue);
    expect((await db.project.findUniqueOrThrow({ where: { id: p.id } })).subscriptionStatus).toBe("PAST_DUE");

    const deleted = { id: "evt_3", type: "customer.subscription.deleted", data: { object: sub("canceled") } } as unknown as Stripe.Event;
    await handleStripeEvent(deleted);
    expect(await db.project.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({ plan: "FREE", subscriptionStatus: "CANCELED" });

    // Data is kept after downgrade.
    await importSource(p.slug, owner.id, json({ a: "A" }));
    const k = await db.stringKey.findFirstOrThrow({ where: { projectId: p.id } });
    expect((await saveTranslation(p.slug, owner.id, k.id, "fr", "Ah")).saved).toBe(true);
  });
});
