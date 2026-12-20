import { getCurrentUser } from "@/server/session";
import { errorResponse } from "@/server/http";
import { getScreenshot } from "@/server/services/strings";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string; key: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return new Response(null, { status: 401 });
    const { slug, key } = await params;
    const data = await getScreenshot(slug, user.id, key);
    if (!data) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(data), {
      headers: { "content-type": TYPES[key.split(".").pop()!] ?? "application/octet-stream", "cache-control": "private, max-age=86400" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
