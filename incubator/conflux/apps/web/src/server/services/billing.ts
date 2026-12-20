import { PLAN_ORDER, PLANS, type PlanId } from "@conflux/core";
import Stripe from "stripe";
import { db } from "../db";
import { AppError } from "../errors";
import { requireEventAccess } from "./access";

let client: Stripe | null = null;
export const billingEnabled = () => Boolean(process.env.STRIPE_SECRET_KEY);

function stripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new AppError("VALIDATION", "Billing is not configured on this instance");
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY);
  return client;
}

/**
 * One-time payment per event. Prices are Stripe Prices with USD/EUR `currency_options`,
 * configured as STRIPE_PRICE_COMMUNITY / STRIPE_PRICE_PRO.
 */
export async function createEventCheckout(eventId: string, userId: string, plan: Exclude<PlanId, "FREE">) {
  const ctx = await requireEventAccess(eventId, userId, "owner");
  if (PLAN_ORDER.indexOf(plan) <= PLAN_ORDER.indexOf(ctx.event.plan)) {
    throw new AppError("VALIDATION", `This event is already on ${ctx.event.plan.toLowerCase()}`);
  }
  const price = process.env[`STRIPE_PRICE_${plan}`];
  if (!price) throw new AppError("VALIDATION", `Missing price configuration for ${plan}`);
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    line_items: [{ price, quantity: 1 }],
    customer_email: user.email,
    customer_creation: "always",
    invoice_creation: { enabled: true, invoice_data: { description: `${ctx.event.name} — Conflux ${plan.toLowerCase()}` } },
    automatic_tax: { enabled: true },
    tax_id_collection: { enabled: true },
    billing_address_collection: "required",
    allow_promotion_codes: true,
    client_reference_id: eventId,
    metadata: { eventId, plan },
    success_url: `${appUrl}/events/${eventId}?paid=1`,
    cancel_url: `${appUrl}/events/${eventId}`,
  });
  if (!session.url) throw new AppError("VALIDATION", "Stripe did not return a checkout URL");
  return session.url;
}

export function verifyWebhook(payload: string, signature: string | null): Stripe.Event {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !signature) throw new AppError("UNAUTHORIZED", "Missing webhook signature");
  try {
    return stripe().webhooks.constructEvent(payload, signature, secret);
  } catch {
    throw new AppError("UNAUTHORIZED", "Invalid webhook signature");
  }
}

/** Idempotent. Only a paid, completed checkout upgrades the plan; never downgrades. */
export async function handleStripeEvent(event: Stripe.Event) {
  if (await db.stripeEvent.findUnique({ where: { id: event.id } })) return { duplicate: true };
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const s = event.data.object;
    const eventId = s.metadata?.eventId;
    const plan = s.metadata?.plan as PlanId | undefined;
    if (eventId && plan && plan in PLANS && s.payment_status === "paid") {
      const current = await db.event.findUnique({ where: { id: eventId }, select: { plan: true } });
      if (current && PLAN_ORDER.indexOf(plan) > PLAN_ORDER.indexOf(current.plan)) {
        await db.event.update({
          where: { id: eventId },
          data: { plan, paidAt: new Date(), stripeCheckoutSessionId: s.id, contentVersion: { increment: 1 } },
        });
      }
    }
  }
  await db.stripeEvent.create({ data: { id: event.id, type: event.type } });
  return { duplicate: false };
}
