import { getCurrentUser } from "@/server/session";
import { errorResponse } from "@/server/http";
import { exportFile } from "@/server/services/strings";

/** Browser download from the dashboard (session auth). */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return Response.json({ error: { code: "UNAUTHORIZED", message: "Sign in first" } }, { status: 401 });
    const { slug } = await params;
    const q = new URL(req.url).searchParams;
    const file = await exportFile(slug, user.id, {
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
