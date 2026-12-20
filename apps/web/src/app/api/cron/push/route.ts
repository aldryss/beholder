import { isCronAuthorized } from "@/server/cron";
import { processOutbox } from "@/server/services/push";

/** Drain the push outbox. Schedule every minute. */
export async function POST(req: Request) {
  if (!isCronAuthorized(req)) return new Response(null, { status: 401 });
  return Response.json(await processOutbox());
}
