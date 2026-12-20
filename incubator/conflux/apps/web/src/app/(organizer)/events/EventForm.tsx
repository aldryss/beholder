import type { Event } from "@prisma/client";

const COMMON_ZONES = ["Europe/Paris", "Europe/London", "Europe/Berlin", "America/New_York", "America/Chicago", "America/Los_Angeles", "America/Sao_Paulo", "Asia/Tokyo", "Asia/Seoul", "Australia/Sydney"];

/** Shared by "create event" and "event settings". */
export function EventForm({ event, action, submit, branding }: { event?: Event; action: (f: FormData) => Promise<void>; submit: string; branding: boolean }) {
  return (
    <form action={action} className="card">
      <label htmlFor="name">Event name</label>
      <input id="name" name="name" required maxLength={100} defaultValue={event?.name} />
      <div className="row">
        <div style={{ flex: 1 }}>
          <label htmlFor="startDate">First day</label>
          <input id="startDate" name="startDate" type="date" required defaultValue={event?.startDate} />
        </div>
        <div style={{ flex: 1 }}>
          <label htmlFor="endDate">Last day</label>
          <input id="endDate" name="endDate" type="date" required defaultValue={event?.endDate} />
        </div>
        <div style={{ flex: 1 }}>
          <label htmlFor="timezone">Time zone</label>
          <input id="timezone" name="timezone" required list="zones" defaultValue={event?.timezone ?? "Europe/Paris"} />
          <datalist id="zones">
            {COMMON_ZONES.map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
        </div>
      </div>
      {event && (
        <>
          <label htmlFor="tagline">Tagline</label>
          <input id="tagline" name="tagline" maxLength={160} defaultValue={event.tagline ?? ""} />
          <label htmlFor="description">Description</label>
          <textarea id="description" name="description" maxLength={5000} defaultValue={event.description ?? ""} />
          <div className="row">
            <div style={{ flex: 1 }}>
              <label htmlFor="venueName">Venue</label>
              <input id="venueName" name="venueName" maxLength={120} defaultValue={event.venueName ?? ""} />
            </div>
            <div style={{ flex: 2 }}>
              <label htmlFor="venueAddress">Address</label>
              <input id="venueAddress" name="venueAddress" maxLength={300} defaultValue={event.venueAddress ?? ""} />
            </div>
          </div>
          <label htmlFor="mapImageUrl">Venue map image URL</label>
          <input id="mapImageUrl" name="mapImageUrl" type="url" defaultValue={event.mapImageUrl ?? ""} placeholder="https://…/plan.png" />
          <div className="row">
            <div style={{ flex: 1 }}>
              <label htmlFor="accentColor">Accent color {branding ? "" : "(paid plans)"}</label>
              <input id="accentColor" name="accentColor" disabled={!branding} defaultValue={event.accentColor ?? ""} placeholder="#5b3fd6" />
            </div>
            <div style={{ flex: 2 }}>
              <label htmlFor="logoUrl">Logo URL {branding ? "" : "(paid plans)"}</label>
              <input id="logoUrl" name="logoUrl" type="url" disabled={!branding} defaultValue={event.logoUrl ?? ""} />
            </div>
          </div>
        </>
      )}
      <div style={{ marginTop: 16 }}>
        <button type="submit">{submit}</button>
      </div>
    </form>
  );
}
