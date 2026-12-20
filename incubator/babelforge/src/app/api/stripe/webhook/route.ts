import { errorResponse } from "@/server/http";
import { handleStripeEvent, verifyWebhook } from "@/server/services/billing";

export async function POST(req: Request) {
  try {
    const event = verifyWebhook(await req.text(), req.headers.get("stripe-signature"));
    await handleStripeEvent(event);
    return Response.json({ received: true });
  } catch (e) {
    return errorResponse(e);
  }
}
