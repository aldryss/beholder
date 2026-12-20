import { errorResponse } from "@/server/http";
import { getCurrentUser } from "@/server/session";
import { analytics } from "@/server/services/attendee";

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Neutralise spreadsheet formula injection from user-provided titles.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** CSV export of favorites per session. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return new Response(null, { status: 401 });
    const { id } = await params;
    const a = await analytics(id, user.id);
    const rows = [["session", "starts_at_utc", "room", "capacity", "track", "favorites"], ...a.sessions.map((s) => [s.title, s.startsAt.toISOString(), s.room, s.capacity, s.track, s.favorites])];
    return new Response(rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n", {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="favorites.csv"' },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
