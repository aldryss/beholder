import Link from "next/link";
import type { ReactNode } from "react";
import { getCurrentUser } from "@/server/session";
import { logoutAction } from "./(organizer)/(auth)/actions";

export async function OrganizerShell({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  return (
    <>
      <header className="top">
        <Link href={user ? "/dashboard" : "/"} className="brand">
          Conflux
        </Link>
        {user ? (
          <form action={logoutAction} className="row">
            <span className="muted small">{user.name}</span>
            <button className="secondary" type="submit">
              Sign out
            </button>
          </form>
        ) : (
          <nav className="row">
            <Link href="/login">Sign in</Link>
            <Link href="/register" className="button">
              Get started
            </Link>
          </nav>
        )}
      </header>
      <main>{children}</main>
    </>
  );
}
