import { db } from "@/server/db";
import { createEvent } from "@/server/services/events";
import { registerUser, userOrgs } from "@/server/services/users";

/** Empty every table between tests. Refuses to run against anything but a *_test database. */
export async function resetDb() {
  if (!/_test(\?|$)/.test(process.env.DATABASE_URL ?? "")) throw new Error("Refusing to truncate: DATABASE_URL is not a *_test database");
  const tables = await db.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
}

let n = 0;
export async function makeOrganizer(name = "camille") {
  n++;
  const user = await registerUser({ email: `${name}${n}@example.com`, name, organization: `${name} Con`, password: "correct horse battery" });
  const [m] = await userOrgs(user.id);
  return { user, orgId: m!.orgId };
}

export async function makeEvent(orgId: string, userId: string, overrides: Record<string, string> = {}) {
  return createEvent(orgId, userId, {
    name: "Mangafest 2027",
    timezone: "Europe/Paris",
    startDate: "2027-03-13",
    endDate: "2027-03-14",
    ...overrides,
  });
}

export const setPlan = (eventId: string, plan: "FREE" | "COMMUNITY" | "PRO") => db.event.update({ where: { id: eventId }, data: { plan } });
export const uuid = () => crypto.randomUUID();
