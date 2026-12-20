import Stripe from "stripe";
import { db } from "../db";
import { AppError } from "../errors";
import { grant, PACKS, type PackId } from "./credits";

let client: Stripe | null = null;
export const billingEnabled = () => Boolean(process.env.STRIPE_SECRET_KEY);

function stripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new AppError("VALIDATION", "Billing is not configured on this instance");
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY);
  return client;
}

/** Credit packs are one-time payments. Prices are multi-currency Stripe Prices (STRIPE_PRICE_PACK_*). */
export async function createPackCheckout(userId: string, pack: PackId) {
  if (!(pack in PACKS)) throw new AppError("VALIDATION", "Unknown pack");
  const price = process.env[`STRIPE_PRICE_${pack}`];
  if (!price) throw new AppError("VALIDATION", `Missing price configuration for ${pack}`);
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    line_items: [{ price, quantity: 1 }],
    customer_email: user.email,
    automatic_tax: { enabled: true },
    client_reference_id: userId,
    metadata: { userId, pack },
    success_url: `${appUrl}/account?paid=1`,
    cancel_url: `${appUrl}/account`,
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

/** Idempotent twice over: by Stripe event id, and by checkout session id on the ledger entry. */
export async function handleStripeEvent(event: Stripe.Event) {
  if (await db.stripeEvent.findUnique({ where: { id: event.id } })) return { duplicate: true };
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const s = event.data.object;
    const pack = s.metadata?.pack as PackId | undefined;
    const userId = s.metadata?.userId;
    if (userId && pack && pack in PACKS && s.payment_status === "paid") {
      const already = await db.creditEntry.findUnique({ where: { stripeSessionId: s.id } });
      if (!already) await db.$transaction((tx) => grant(tx, userId, PACKS[pack].credits, "PURCHASE", { stripeSessionId: s.id }));
    }
  }
  await db.stripeEvent.create({ data: { id: event.id, type: event.type } });
  return { duplicate: false };
}
