import Link from "next/link";
import { OrganizerShell } from "./OrganizerShell";

export default function Home() {
  return (
    <OrganizerShell>
      <h1>Your convention, in every visitor&apos;s pocket.</h1>
      <p className="muted">
        Turn your programme spreadsheet into a live event app in an afternoon: schedule, favorites, map, exhibitors, and notifications when a panel
        moves. Works offline in crowded halls. Pay per event, no subscription.
      </p>
      <div className="row" style={{ margin: "24px 0" }}>
        <Link href="/register" className="button">
          Create your event
        </Link>
      </div>
      <div className="grid">
        <div className="card"><strong>Import your spreadsheet</strong><p className="small muted">CSV from Excel or Google Sheets, French or English headers.</p></div>
        <div className="card"><strong>Live changes</strong><p className="small muted">Move a panel: visitors who starred it get a notification.</p></div>
        <div className="card"><strong>Offline-first</strong><p className="small muted">The whole programme is downloaded once and works without network.</p></div>
        <div className="card"><strong>Know what works</strong><p className="small muted">Anonymous favorites per session to size rooms for next year.</p></div>
      </div>
      <h2>Pricing per event</h2>
      <div className="grid">
        <div className="card"><strong>Free</strong><p className="small muted">40 sessions · 3 rooms · Conflux badge</p></div>
        <div className="card"><strong>Community — $390</strong><p className="small muted">400 sessions · push notifications · your logo and colors · analytics</p></div>
        <div className="card"><strong>Pro — $990</strong><p className="small muted">Unlimited sessions and rooms · analytics export</p></div>
      </div>
    </OrganizerShell>
  );
}
