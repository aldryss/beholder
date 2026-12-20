import { errorResponse } from "@/server/http";
import { buildSnapshot, publicVersion } from "@/server/services/attendee";

export const dynamic = "force-dynamic";

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "if-none-match, content-type" };

/**
 * Full event snapshot. Clients poll with If-None-Match; an unchanged event costs one indexed
 * lookup and a 304. CDN-cacheable for 30 s.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const version = await publicVersion(slug);
    if (version === null) return Response.json({ error: { code: "NOT_FOUND", message: "Event not found" } }, { status: 404, headers: CORS });
    const etag = `"v${version}"`;
    const headers = { ...CORS, etag, "cache-control": "public, max-age=30, stale-while-revalidate=300" };
    if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
    return Response.json(await buildSnapshot(slug), { headers });
  } catch (e) {
    return errorResponse(e);
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
