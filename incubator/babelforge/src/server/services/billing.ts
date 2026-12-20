import Stripe from "stripe";
import type { Plan, SubscriptionStatus } from "@prisma/client";
import { db } from "../db";
import { AppError } from "../errors";
import { requireAccess } from "./access";

export type PaidPlan = "INDIE" | "STUDIO";
export type Interval = "monthly" | "yearly";

let stripeClient: Stripe | null = null;

export function billingEnabled(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

function stripe(): Stripe {
  if (!process.env.STRIPE_SECRET_KEY) throw new AppError("VALIDATION", "Billing is not configured on this instance");
  stripeClient ??= new Stripe(process.env.STRIPE_SECRET_KEY);
  return stripeClient;
}

/**
 * One Stripe Price per plan and interval. Prices use Stripe multi-currency (`currency_options`)
 * so USD and EUR customers share the same Price id.
 */
function priceId(plan: PaidPlan, interval: Interval): string {
  const id = process.env[`STRIPE_PRICE_${plan}_${interval.toUpperCase()}`];
  if (!id) throw new AppError("VALIDATION", `Missing price configuration for ${plan} ${interval}`);
  return id;
}

export function planForPrice(price: string | undefined): Plan | null {
  if (!price) return null;
  for (const plan of ["INDIE", "STUDIO"] as const) {
    for (const interval of ["MONTHLY", "YEARLY"]) {
      if (process.env[`STRIPE_PRICE_${plan}_${interval}`] === price) return plan;
    }
  }
  return null;
}

export function mapStripeStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  switch (status) {
    case "active":
    case "trialing":
      return "ACTIVE";
    case "past_due":
    case "unpaid":
    case "incomplete":
    case "paused":
      return "PAST_DUE";
    default:
      return "CANCELED";
  }
}

export async function createCheckoutSession(slug: string, userId: string, plan: PaidPlan, interval: Interval) {
  const ctx = await requireAccess(slug, userId, "billing");
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: priceId(plan, interval), quantity: 1 }],
    client_reference_id: ctx.project.id,
    ...(ctx.project.stripeCustomerId ? { customer: ctx.project.stripeCustomerId } : { customer_email: user.email }),
    subscription_data: { metadata: { projectId: ctx.project.id } },
    metadata: { projectId: ctx.project.id },
    automatic_tax: { enabled: true },
    tax_id_collection: { enabled: true },
    billing_address_collection: "required",
    allow_promotion_codes: true,
    success_url: `${appUrl}/projects/${slug}/settings?billing=success`,
    cancel_url: `${appUrl}/projects/${slug}/settings?billing=cancel`,
  });
  if (!session.url) throw new AppError("VALIDATION", "Stripe did not return a checkout URL");
  return session.url;
}

export async function createPortalSession(slug: string, userId: string) {
  const ctx = await requireAccess(slug, userId, "billing");
  if (!ctx.project.stripeCustomerId) throw new AppError("VALIDATION", "This project has no billing account yet");
  const session = await stripe().billingPortal.sessions.create({
    customer: ctx.project.stripeCustomerId,
    return_url: `${process.env.APP_URL ?? "http://localhost:3000"}/projects/${slug}/settings`,
  });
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

async function applySubscription(sub: Stripe.Subscription) {
  const projectId = sub.metadata?.projectId;
  if (!projectId) return;
  const status = mapStripeStatus(sub.status);
  const plan = planForPrice(sub.items.data[0]?.price.id);
  await db.project.update({
    where: { id: projectId },
    data: {
      stripeSubscriptionId: sub.id,
      stripeCustomerId: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
      subscriptionStatus: status,
      // A canceled subscription returns the project to FREE.
      plan: status === "CANCELED" ? "FREE" : (plan ?? undefined),
    },
  });
}

/**
 * Process a verified Stripe event. Idempotent: an event id is processed at most once.
 * Subscription state is always taken from the subscription object, never inferred from event order.
 */
export async function handleStripeEvent(event: Stripe.Event, fetchSubscription?: (id: string) => Promise<Stripe.Subscription>) {
  const already = await db.stripeEvent.findUnique({ where: { id: event.id } });
  if (already) return { duplicate: true };

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;
      const projectId = session.client_reference_id ?? session.metadata?.projectId;
      if (projectId && session.customer) {
        await db.project.update({
          where: { id: projectId },
          data: { stripeCustomerId: typeof session.customer === "string" ? session.customer : session.customer.id },
        });
      }
      if (session.subscription) {
        const id = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
        const fetcher = fetchSubscription ?? ((sid: string) => stripe().subscriptions.retrieve(sid));
        await applySubscription(await fetcher(id));
      }
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      await applySubscription(event.data.object);
      break;
    default:
      break;
  }
  await db.stripeEvent.create({ data: { id: event.id, type: event.type } });
  return { duplicate: false };
}
