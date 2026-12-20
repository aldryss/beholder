import { errorResponse } from "@/server/http";
import { registerDevice } from "@/server/services/attendee";

/** Anonymous device registration: push token (optional) and favorites. Idempotent. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const body: unknown = await req.json().catch(() => null);
    return Response.json(await registerDevice(slug, body));
  } catch (e) {
    return errorResponse(e);
  }
}
