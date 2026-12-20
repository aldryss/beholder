import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Conflux", template: "%s · Conflux" },
  description: "The event app for conventions: live schedule, favorites, maps and notifications.",
};

/** Root layout is shared by the organizer back-office and the public attendee pages. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
