import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { getCurrentUser } from "@/server/session";
import { buildSnapshot } from "@/server/services/attendee";
import { AttendeeApp } from "./AttendeeApp";

type Props = { params: Promise<{ slug: string }> };

/** Organizers of the event can preview drafts; everyone else only sees published events. */
async function load(slug: string) {
  try {
    return { snapshot: await buildSnapshot(slug), preview: false };
  } catch (e) {
    if (!(e instanceof AppError && e.code === "NOT_FOUND")) throw e;
    const user = await getCurrentUser();
    const member = user && (await db.event.findFirst({ where: { slug, org: { members: { some: { userId: user.id } } } }, select: { id: true } }));
    if (!member) notFound();
    return { snapshot: await buildSnapshot(slug, { preview: true }), preview: true };
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const e = await db.event.findUnique({ where: { slug }, select: { name: true, tagline: true, status: true } });
  if (!e || e.status === "DRAFT") return { title: "Event" };
  return { title: e.name, description: e.tagline ?? undefined, manifest: `/e/${slug}/manifest.webmanifest` };
}

export const dynamic = "force-dynamic";

export default async function EventPublicPage({ params }: Props) {
  const { slug } = await params;
  const { snapshot, preview } = await load(slug);
  return <AttendeeApp initial={snapshot} preview={preview} />;
}
