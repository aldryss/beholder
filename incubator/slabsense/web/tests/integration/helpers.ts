import { db } from "@/server/db";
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
export async function makeUser(name = "collector") {
  n++;
  return registerUser({ email: `${name}${n}@example.com`, name, password: "correct horse battery" });
}
