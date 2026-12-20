import { z } from "zod";
import { hashPassword, verifyPassword } from "../auth";
import { db } from "../db";
import { AppError } from "../errors";

export const registerSchema = z.object({
  email: z.email().transform((e) => e.toLowerCase().trim()),
  name: z.string().trim().min(1).max(60),
  organization: z.string().trim().min(1).max(80),
  password: z.string().min(10, "Password must be at least 10 characters").max(200),
});

/** Sign-up creates the user and their organization in one step. */
export async function registerUser(input: z.input<typeof registerSchema>) {
  const data = registerSchema.parse(input);
  if (await db.user.findUnique({ where: { email: data.email } })) {
    throw new AppError("CONFLICT", "An account already exists for this email");
  }
  return db.user.create({
    data: {
      email: data.email,
      name: data.name,
      passwordHash: await hashPassword(data.password),
      memberships: { create: { role: "OWNER", org: { create: { name: data.organization } } } },
    },
    select: { id: true, email: true, name: true },
  });
}

let dummyHash: Promise<string> | undefined;

export async function authenticate(email: string, password: string) {
  const user = await db.user.findUnique({ where: { email: email.toLowerCase().trim() } });
  dummyHash ??= hashPassword("timing-equaliser");
  const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
  if (!user || !ok) throw new AppError("UNAUTHORIZED", "Invalid email or password");
  return { id: user.id, email: user.email, name: user.name };
}

export async function userOrgs(userId: string) {
  return db.orgMember.findMany({ where: { userId }, include: { org: true }, orderBy: { org: { createdAt: "asc" } } });
}

/** Add an existing user to the organization as editor (owners only). */
export async function addEditor(orgId: string, actorId: string, email: string) {
  const actor = await db.orgMember.findUnique({ where: { orgId_userId: { orgId, userId: actorId } } });
  if (actor?.role !== "OWNER") throw new AppError("FORBIDDEN", "Only owners can manage the team");
  const user = await db.user.findUnique({ where: { email: email.toLowerCase().trim() } });
  if (!user) throw new AppError("NOT_FOUND", "No account for this email: ask them to sign up first");
  await db.orgMember.upsert({
    where: { orgId_userId: { orgId, userId: user.id } },
    create: { orgId, userId: user.id, role: "EDITOR" },
    update: {},
  });
}
