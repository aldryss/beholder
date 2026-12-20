"use server";

import { redirect } from "next/navigation";
import { errorMessage } from "@/server/http";
import { endSession, startSession } from "@/server/session";
import { authenticate, registerUser } from "@/server/services/users";

export interface FormState {
  error?: string;
}

/** Only allow same-site relative redirects after sign-in. */
function safeNext(next: FormDataEntryValue | null): string {
  const n = typeof next === "string" ? next : "";
  return n.startsWith("/") && !n.startsWith("//") ? n : "/dashboard";
}

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  try {
    const user = await authenticate(String(form.get("email") ?? ""), String(form.get("password") ?? ""));
    await startSession(user.id);
  } catch (e) {
    return { error: errorMessage(e) ?? "Something went wrong" };
  }
  redirect(safeNext(form.get("next")));
}

export async function registerAction(_: FormState, form: FormData): Promise<FormState> {
  try {
    const user = await registerUser({
      email: String(form.get("email") ?? ""),
      name: String(form.get("name") ?? ""),
      organization: String(form.get("organization") ?? ""),
      password: String(form.get("password") ?? ""),
    });
    await startSession(user.id);
  } catch (e) {
    return { error: errorMessage(e) ?? "Something went wrong" };
  }
  redirect(safeNext(form.get("next")));
}

export async function logoutAction() {
  await endSession();
  redirect("/");
}
