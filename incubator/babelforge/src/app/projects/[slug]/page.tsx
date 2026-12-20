import Link from "next/link";
import { FORMATS, FORMAT_IDS } from "@/lib/formats";
import { localeLabel } from "@/lib/locales";
import { can } from "@/lib/permissions";
import { guard } from "@/server/page-guard";
import { requireUser } from "@/server/session";
import { requireAccess } from "@/server/services/access";
import { localeStats } from "@/server/services/projects";
import { Flash } from "../../Flash";
import { addLocaleAction, importSourceAction, importTranslationsAction, removeLocaleAction } from "../actions";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string; ok?: string }> };

export default async function ProjectPage({ params, searchParams }: Props) {
  const user = await requireUser();
  const { slug } = await params;
  const { error, ok } = await searchParams;
  const ctx = await guard(requireAccess(slug, user.id, "view"));
  const { project, membership } = ctx;
  const manager = can(membership.role, "manageProject");
  const visible = ctx.targetLocales.filter((l) => manager || membership.locales.length === 0 || membership.locales.includes(l));
  const stats = await localeStats(project.id, visible);
  const pct = (n: number, d: number) => (d === 0 ? 0 : Math.round((n / d) * 100));

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>{project.name}</h1>
        {manager && (
          <Link href={`/projects/${slug}/settings`} className="button secondary">
            Settings
          </Link>
        )}
      </div>
      <p className="muted small">
        Source: {localeLabel(project.sourceLocale)} ({project.sourceLocale}) · Plan {project.plan.toLowerCase()} · {stats[0]?.total ?? 0} strings
      </p>
      <Flash error={error} ok={ok} />

      <h2>Languages</h2>
      {stats.length === 0 && <p className="muted">No target language yet.</p>}
      <div className="grid">
        {stats.map((s) => (
          <div key={s.locale} className="card">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <strong>
                {localeLabel(s.locale)} <span className="muted small">{s.locale}</span>
              </strong>
              <span className="small">{pct(s.translated, s.total)}%</span>
            </div>
            <div className="progress" title={`${s.approved} approved, ${s.translated} translated of ${s.total}`} style={{ margin: "8px 0" }}>
              <span style={{ width: `${pct(s.approved, s.total)}%`, background: "var(--ok)" }} />
              <span style={{ width: `${pct(s.translated - s.approved, s.total)}%`, background: "var(--accent)" }} />
            </div>
            <div className="small muted">
              {s.approved} approved · {s.needsReview} to review · {s.stale} outdated
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <Link href={`/projects/${slug}/translate/${s.locale}`} className="button">
                Translate
              </Link>
              {manager && (
                <form action={removeLocaleAction.bind(null, slug, s.locale)}>
                  <button className="danger" type="submit" title="Translations are kept and restored if you add the language again">
                    Remove
                  </button>
                </form>
              )}
            </div>
          </div>
        ))}
      </div>

      {manager && (
        <>
          <form action={addLocaleAction.bind(null, slug)} className="row" style={{ marginTop: 12, maxWidth: 420 }}>
            <input name="locale" placeholder="Add a language, e.g. ja" required style={{ flex: 1 }} />
            <button type="submit">Add</button>
          </form>

          <h2>Import source strings</h2>
          <form action={importSourceAction.bind(null, slug)} className="card" encType="multipart/form-data">
            <div className="row">
              <input type="file" name="file" required accept=".json,.po,.pot,.csv" style={{ flex: 2 }} />
              <select name="format" defaultValue="" style={{ flex: 1 }}>
                <option value="">Detect format</option>
                {FORMAT_IDS.map((id) => (
                  <option key={id} value={id}>
                    {FORMATS[id].label}
                  </option>
                ))}
              </select>
            </div>
            <label className="row" style={{ fontWeight: 400 }}>
              <input type="checkbox" name="archiveMissing" defaultChecked /> Archive strings missing from this file (they are restored if they come back)
            </label>
            <button type="submit">Import</button>
          </form>

          <h2>Import existing translations</h2>
          <form action={importTranslationsAction.bind(null, slug)} className="card" encType="multipart/form-data">
            <div className="row">
              <input type="file" name="file" required accept=".json,.po,.csv" style={{ flex: 2 }} />
              <select name="locale" required style={{ flex: 1 }}>
                {ctx.targetLocales.map((l) => (
                  <option key={l} value={l}>
                    {localeLabel(l)} ({l})
                  </option>
                ))}
              </select>
            </div>
            <label className="row" style={{ fontWeight: 400 }}>
              <input type="checkbox" name="overwrite" /> Overwrite existing translations
            </label>
            <label className="row" style={{ fontWeight: 400 }}>
              <input type="checkbox" name="approved" /> Mark as approved
            </label>
            <button type="submit">Import translations</button>
          </form>

          <h2>Export</h2>
          <form action={`/api/projects/${slug}/export`} method="get" className="card row">
            <select name="locale" defaultValue={ctx.targetLocales[0] ?? project.sourceLocale}>
              {[project.sourceLocale, ...ctx.targetLocales].map((l) => (
                <option key={l} value={l}>
                  {localeLabel(l)} ({l})
                </option>
              ))}
              <option value="all">All languages (CSV only)</option>
            </select>
            <select name="format" defaultValue="json-flat">
              {FORMAT_IDS.map((id) => (
                <option key={id} value={id}>
                  {FORMATS[id].label}
                </option>
              ))}
            </select>
            <select name="fallback" defaultValue="source">
              <option value="source">Missing → source text</option>
              <option value="empty">Missing → empty</option>
              <option value="omit">Missing → omit key</option>
            </select>
            <label className="row" style={{ fontWeight: 400, margin: 0 }}>
              <input type="checkbox" name="onlyApproved" value="true" /> Approved only
            </label>
            <button type="submit">Download</button>
          </form>
        </>
      )}
    </>
  );
}
