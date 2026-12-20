import { z } from "zod";
import { hashPassword, verifyPassword } from "../auth";
import { db } from "../db";
import { AppError } from "../errors";
import { grant, SIGNUP_CREDITS } from "./credits";

export const registerSchema = z.object({
  email: z.email().transform((e) => e.toLowerCase().trim()),
  name: z.string().trim().min(1).max(60),
  password: z.string().min(10, "Password must be at least 10 characters").max(200),
});

export async function registerUser(input: z.input<typeof registerSchema>) {
  const data = registerSchema.parse(input);
  if (await db.user.findUnique({ where: { email: data.email } })) throw new AppError("CONFLICT", "An account already exists for this email");
  const passwordHash = await hashPassword(data.password);
  return db.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { email: data.email, name: data.name, passwordHash }, select: { id: true, email: true, name: true } });
    await grant(tx, user.id, SIGNUP_CREDITS, "SIGNUP_BONUS");
    return user;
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

export const settingsSchema = z.object({
  currency: z.enum(["USD", "EUR", "GBP", "CAD", "AUD", "JPY"]),
  sellFeeRate: z.number().min(0).max(0.5),
  shippingPerCardCents: z.number().int().min(0).max(100_000),
  minGainCents: z.number().int().min(0).max(1_000_000),
  trainingConsent: z.boolean(),
});

export async function updateSettings(userId: string, input: z.input<typeof settingsSchema>) {
  return db.user.update({ where: { id: userId }, data: settingsSchema.parse(input) });
}
