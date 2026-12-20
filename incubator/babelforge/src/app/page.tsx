import Link from "next/link";

export default function Home() {
  return (
    <>
      <h1>Ship your indie game in 10 languages, with your community.</h1>
      <p className="muted">
        Import your string file, invite volunteers from your Discord, and get clean files back in your build. Context screenshots,
        character limits and placeholder checks included.
      </p>
      <div className="row" style={{ margin: "24px 0" }}>
        <Link href="/register" className="button">
          Start free
        </Link>
        <a href="#pricing" className="button secondary">
          Pricing
        </a>
      </div>
      <div className="grid">
        <div className="card">
          <strong>Game formats</strong>
          <p className="muted small">JSON, gettext PO, Godot CSV, Unity Localization CSV.</p>
        </div>
        <div className="card">
          <strong>Context for translators</strong>
          <p className="muted small">Screenshots, descriptions and UI character limits next to every string.</p>
        </div>
        <div className="card">
          <strong>No broken builds</strong>
          <p className="muted small">Placeholders and rich text tags are checked before a translation is saved.</p>
        </div>
        <div className="card">
          <strong>Patch-friendly</strong>
          <p className="muted small">Re-import your source: changed strings are flagged as outdated automatically.</p>
        </div>
      </div>
      <h2 id="pricing">Pricing per game, unlimited volunteers</h2>
      <div className="grid">
        <div className="card">
          <strong>Free</strong>
          <p className="small muted">500 strings · 2 languages · 5 members</p>
        </div>
        <div className="card">
          <strong>Indie — $19/mo</strong>
          <p className="small muted">10,000 strings · 15 languages · unlimited members · API · screenshots</p>
        </div>
        <div className="card">
          <strong>Studio — $49/mo</strong>
          <p className="small muted">100,000 strings · unlimited languages · everything in Indie</p>
        </div>
      </div>
    </>
  );
}
