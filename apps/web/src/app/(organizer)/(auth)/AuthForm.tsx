"use client";

import { useActionState } from "react";
import type { FormState } from "./actions";

export function AuthForm({
  action,
  mode,
  next,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  mode: "login" | "register";
  next?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="card">
      {state.error && <div className="alert error">{state.error}</div>}
      <input type="hidden" name="next" value={next ?? ""} />
      {mode === "register" && (
        <>
          <label htmlFor="name">Your name</label>
          <input id="name" name="name" required maxLength={60} autoComplete="name" />
          <label htmlFor="organization">Organization</label>
          <input id="organization" name="organization" required maxLength={80} placeholder="e.g. Mangafest Association" />
        </>
      )}
      <label htmlFor="email">Email</label>
      <input id="email" name="email" type="email" required autoComplete="email" />
      <label htmlFor="password">Password</label>
      <input
        id="password"
        name="password"
        type="password"
        required
        minLength={mode === "register" ? 10 : undefined}
        autoComplete={mode === "register" ? "new-password" : "current-password"}
      />
      <div style={{ marginTop: 16 }}>
        <button type="submit" disabled={pending}>
          {mode === "register" ? "Create account" : "Sign in"}
        </button>
      </div>
    </form>
  );
}
