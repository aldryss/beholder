import Link from "next/link";

const TABS = [
  ["", "Overview"],
  ["/program", "Programme"],
  ["/exhibitors", "Exhibitors"],
  ["/announcements", "Announcements"],
  ["/analytics", "Analytics"],
  ["/edit", "Settings"],
] as const;

export function EventNav({ eventId, name, current }: { eventId: string; name: string; current: (typeof TABS)[number][0] }) {
  return (
    <>
      <p className="small">
        <Link href="/dashboard">← Events</Link>
      </p>
      <h1>{name}</h1>
      <nav className="sub" aria-label="Event sections">
        {TABS.map(([path, label]) => (
          <Link key={path} href={`/events/${eventId}${path}`} aria-current={path === current ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
    </>
  );
}
