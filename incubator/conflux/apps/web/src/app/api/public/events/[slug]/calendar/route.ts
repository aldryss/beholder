import { buildIcs } from "@conflux/core";
import { errorResponse } from "@/server/http";
import { buildSnapshot } from "@/server/services/attendee";

/** GET /api/public/events/:slug/calendar?ids=a,b → .ics of the attendee's favorites. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const ids = new Set((new URL(req.url).searchParams.get("ids") ?? "").split(",").filter(Boolean).slice(0, 500));
    const snap = await buildSnapshot(slug);
    const rooms = new Map(snap.rooms.map((r) => [r.id, r.name]));
    const appUrl = process.env.APP_URL ?? "http://localhost:3000";
    const ics = buildIcs(
      snap.event.name,
      snap.sessions
        .filter((s) => ids.has(s.id))
        .map((s) => ({
          uid: `${s.id}@conflux`,
          title: s.title,
          description: s.description,
          location: [s.roomId ? rooms.get(s.roomId) : null, snap.event.venueName].filter(Boolean).join(", ") || null,
          startsAt: new Date(s.startsAt),
          endsAt: new Date(s.endsAt),
          url: `${appUrl}/e/${slug}?session=${s.id}`,
          cancelled: s.status === "CANCELLED",
        })),
    );
    return new Response(ics, {
      headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="${slug}.ics"` },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
