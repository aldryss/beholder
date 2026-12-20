import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { getCurrentUser } from "@/server/session";
import { logoutAction } from "./(auth)/actions";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Slabsense", template: "%s · Slabsense" },
  description: "Know before you grade: centering, condition and expected value for PSA, BGS, CGC and SGC.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  return (
    <html lang="en">
      <body>
        <header className="top">
          <Link href={user ? "/cards" : "/"} className="brand">
            Slabsense
          </Link>
          {user ? (
            <nav className="row">
              <Link href="/cards">Cards</Link>
              <Link href="/submissions">Submissions</Link>
              <Link href="/account">Account</Link>
              <form action={logoutAction}>
                <button className="secondary" type="submit">
                  Sign out
                </button>
              </form>
            </nav>
          ) : (
            <nav className="row">
              <Link href="/login">Sign in</Link>
              <Link href="/register" className="button">
                Try free
              </Link>
            </nav>
          )}
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
