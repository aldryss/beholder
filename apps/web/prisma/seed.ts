/**
 * Demo data: organizer demo@conflux.dev / demo-password-123 and a published event at /e/demo-con.
 */
import { db } from "../src/server/db";
import { createAnnouncement, upsertExhibitor } from "../src/server/services/attendee";
import { createEvent, publishEvent } from "../src/server/services/events";
import { importSessionsCsv } from "../src/server/services/program";
import { registerUser, userOrgs } from "../src/server/services/users";

const CSV = `title,date,start,end,room,track,speakers,description
Opening ceremony,2027-03-13,10:00,10:30,Main stage,General,,Welcome to Demo Con!
Voice acting Q&A,2027-03-13,14:00,15:00,Room A,Voice acting,Alice Martin,Meet the voice behind your favorite hero.
Manga drawing workshop,2027-03-13,14:00,16:00,Room B,Workshops,Bob Chen,Bring your pencils.
Retro gaming tournament,2027-03-13,16:00,18:00,Arena,Gaming,,Street Fighter II bracket.
Cosplay contest,2027-03-14,15:00,17:00,Main stage,Cosplay,Alice Martin;Bob Chen,Judged by our guests.
Closing,2027-03-14,18:00,18:30,Main stage,General,,See you next year!`;

async function main() {
  if (await db.user.findUnique({ where: { email: "demo@conflux.dev" } })) return console.log("Seed already applied.");
  const user = await registerUser({ email: "demo@conflux.dev", name: "Demo Organizer", organization: "Demo Con Association", password: "demo-password-123" });
  const [m] = await userOrgs(user.id);
  const ev = await createEvent(m!.orgId, user.id, {
    name: "Demo Con",
    timezone: "Europe/Paris",
    startDate: "2027-03-13",
    endDate: "2027-03-14",
    venueName: "Hall 4",
    venueAddress: "1 Place de la Porte de Versailles, Paris",
  });
  await db.event.update({ where: { id: ev.id }, data: { plan: "COMMUNITY", slug: "demo-con" } });
  await importSessionsCsv(ev.id, user.id, CSV, "append");
  await upsertExhibitor(ev.id, user.id, { name: "Inkwell Studio", booth: "B12", category: "Artists" });
  await upsertExhibitor(ev.id, user.id, { name: "Pixel Forge", booth: "C3", category: "Indie games" });
  await publishEvent(ev.id, user.id);
  await createAnnouncement(ev.id, user.id, { title: "Doors open at 9:30", body: "Badge pickup at the north entrance." });
  console.log("Seeded /e/demo-con — sign in as demo@conflux.dev / demo-password-123");
}

main().finally(() => db.$disconnect());
