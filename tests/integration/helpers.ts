import { db } from "@/server/db";
import { createProject } from "@/server/services/projects";
import { registerUser } from "@/server/services/users";

/** Empty every table between tests. Refuses to run against anything but a *_test database. */
export async function resetDb() {
  if (!/_test(\?|$)/.test(process.env.DATABASE_URL ?? "")) {
    throw new Error("Refusing to truncate: DATABASE_URL is not a *_test database");
  }
  const tables = await db.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
}

let n = 0;
export async function makeUser(name = "user") {
  n++;
  return registerUser({ email: `${name}${n}@example.com`, name, password: "correct horse battery" });
}

export async function makeProject(ownerId: string, targets = ["fr", "de"]) {
  return createProject(ownerId, { name: "My Game", sourceLocale: "en", targetLocales: targets });
}

export async function addMember(projectId: string, userId: string, role: "MANAGER" | "REVIEWER" | "TRANSLATOR", locales: string[] = []) {
  return db.membership.create({ data: { projectId, userId, role, locales } });
}

export async function setPlan(projectId: string, plan: "FREE" | "INDIE" | "STUDIO") {
  return db.project.update({ where: { id: projectId }, data: { plan } });
}

export const json = (o: Record<string, string>) => ({ name: "en.json", content: JSON.stringify(o) });
