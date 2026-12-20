import { errorResponse } from "@/server/http";
import { deleteDevice } from "@/server/services/attendee";

/** Erase this device's data (favorites, push token). */
export async function DELETE(_req: Request, { params }: { params: Promise<{ slug: string; deviceId: string }> }) {
  try {
    const { slug, deviceId } = await params;
    await deleteDevice(slug, deviceId);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
