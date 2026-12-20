import { errorResponse } from "@/server/http";
import { exportForProject } from "@/server/services/strings";
import { authenticateApiToken } from "@/server/services/tokens";

/**
 * CI export. GET /api/v1/projects/:slug/export?locale=fr&format=json-flat[&onlyApproved=true][&fallback=source]
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const ctx = await authenticateApiToken(slug, req.headers.get("authorization"), false);
    const q = new URL(req.url).searchParams;
    const file = await exportForProject(ctx.project, ctx.targetLocales, {
      locale: q.get("locale") ?? "",
      format: (q.get("format") ?? "json-flat") as never,
      onlyApproved: q.get("onlyApproved") ?? undefined,
      fallback: (q.get("fallback") ?? undefined) as never,
    });
    return new Response(file.body, {
      headers: { "content-type": file.contentType, "content-disposition": `attachment; filename="${file.fileName}"` },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
