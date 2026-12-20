import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { getCurrentUser } from "@/server/session";
import { logoutAction } from "./(auth)/actions";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Babelforge", template: "%s · Babelforge" },
  description: "Community localization for indie games.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  return (
    <html lang="en">
      <body>
        <header className="top">
          <Link href={user ? "/projects" : "/"} className="brand">
            Babelforge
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
      </body>
    </html>
  );
}
