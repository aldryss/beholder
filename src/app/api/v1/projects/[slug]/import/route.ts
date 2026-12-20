import { errorResponse } from "@/server/http";
import { importSourceForProject } from "@/server/services/strings";
import { authenticateApiToken } from "@/server/services/tokens";

/**
 * CI source import (write token). Body: raw file content.
 * POST /api/v1/projects/:slug/import?fileName=en.json[&format=json-flat][&archiveMissing=false]
 */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const ctx = await authenticateApiToken(slug, req.headers.get("authorization"), true);
    const q = new URL(req.url).searchParams;
    const report = await importSourceForProject(
      ctx.project.id,
      ctx.project.sourceLocale,
      ctx.targetLocales,
      ctx.limits.maxKeys,
      { name: q.get("fileName") ?? "", content: await req.text() },
      { format: q.get("format") ?? undefined, archiveMissing: q.get("archiveMissing") !== "false" },
      null,
    );
    return Response.json(report);
  } catch (e) {
    return errorResponse(e);
  }
}
