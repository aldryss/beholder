import { db } from "@/server/db";

/** Per-event PWA manifest so "Add to home screen" installs this convention's app. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const e = await db.event.findUnique({ where: { slug }, select: { name: true, accentColor: true, status: true, plan: true } });
  if (!e || e.status === "DRAFT") return new Response(null, { status: 404 });
  return Response.json(
    {
      name: e.name,
      short_name: e.name.slice(0, 12),
      start_url: `/e/${slug}`,
      scope: `/e/${slug}`,
      display: "standalone",
      background_color: "#ffffff",
      theme_color: (e.plan !== "FREE" && e.accentColor) || "#5b3fd6",
      icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
    },
    { headers: { "content-type": "application/manifest+json" } },
  );
}
