import { isCronAuthorized } from "@/server/cron";
import { archiveFinishedEvents } from "@/server/services/events";

/** Archive events 30 days after they end. Schedule daily. */
export async function POST(req: Request) {
  if (!isCronAuthorized(req)) return new Response(null, { status: 401 });
  return Response.json({ archived: await archiveFinishedEvents() });
}
