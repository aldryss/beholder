import { z } from "zod";
import { hashPassword, verifyPassword } from "../auth";
import { db } from "../db";
import { AppError } from "../errors";

export const registerSchema = z.object({
  email: z.email().transform((e) => e.toLowerCase().trim()),
  name: z.string().trim().min(1).max(60),
  password: z.string().min(10, "Password must be at least 10 characters").max(200),
});

export async function registerUser(input: z.input<typeof registerSchema>) {
  const data = registerSchema.parse(input);
  const existing = await db.user.findUnique({ where: { email: data.email } });
  if (existing) throw new AppError("CONFLICT", "An account already exists for this email");
  return db.user.create({
    data: { email: data.email, name: data.name, passwordHash: await hashPassword(data.password) },
    select: { id: true, email: true, name: true },
  });
}

let dummyHash: Promise<string> | undefined;

export async function authenticate(email: string, password: string) {
  const user = await db.user.findUnique({ where: { email: email.toLowerCase().trim() } });
  // Always run a bcrypt comparison so unknown emails take as long as wrong passwords.
  dummyHash ??= hashPassword("timing-equaliser");
  const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
  if (!user || !ok) throw new AppError("UNAUTHORIZED", "Invalid email or password");
  return { id: user.id, email: user.email, name: user.name };
}

/** GDPR: delete the account. Owned projects are deleted too; the UI warns before calling this. */
export async function deleteAccount(userId: string) {
  await db.$transaction([
    db.project.deleteMany({ where: { memberships: { some: { userId, role: "OWNER" } } } }),
    db.user.delete({ where: { id: userId } }),
  ]);
}
