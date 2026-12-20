import QRCode from "qrcode";
import { errorResponse } from "@/server/http";
import { getCurrentUser } from "@/server/session";
import { requireEventAccess } from "@/server/services/access";

/** Printable QR code pointing to the public event page (organizers only). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return new Response(null, { status: 401 });
    const { id } = await params;
    const { event } = await requireEventAccess(id, user.id, "read");
    const url = `${process.env.APP_URL ?? "http://localhost:3000"}/e/${event.slug}`;
    const png = await QRCode.toBuffer(url, { width: 1024, margin: 2, errorCorrectionLevel: "M" });
    return new Response(new Uint8Array(png), {
      headers: { "content-type": "image/png", "content-disposition": `inline; filename="${event.slug}-qr.png"` },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
