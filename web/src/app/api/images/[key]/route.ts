import { errorResponse } from "@/server/http";
import { getCurrentUser } from "@/server/session";
import { getImage } from "@/server/services/cards";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

/** Card photos are private to their owner. */
export async function GET(_req: Request, { params }: { params: Promise<{ key: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return new Response(null, { status: 401 });
    const { key } = await params;
    const data = await getImage(user.id, key);
    if (!data) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(data), { headers: { "content-type": TYPES[key.split(".").pop()!] ?? "application/octet-stream", "cache-control": "private, max-age=86400" } });
  } catch (e) {
    return errorResponse(e);
  }
}
