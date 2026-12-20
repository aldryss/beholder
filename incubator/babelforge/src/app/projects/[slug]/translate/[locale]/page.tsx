import Link from "next/link";
import { localeLabel } from "@/lib/locales";
import { can } from "@/lib/permissions";
import { guard } from "@/server/page-guard";
import { requireUser } from "@/server/session";
import { requireAccess } from "@/server/services/access";
import { listStrings, type StringFilter } from "@/server/services/strings";
import { Flash } from "../../../../Flash";
import { Editor } from "./Editor";

const FILTERS: Array<[StringFilter, string]> = [
  ["todo", "To do"],
  ["untranslated", "Untranslated"],
  ["stale", "Outdated"],
  ["review", "To review"],
  ["approved", "Approved"],
  ["all", "All"],
];

type Props = {
  params: Promise<{ slug: string; locale: string }>;
  searchParams: Promise<{ filter?: string; q?: string; page?: string; error?: string; ok?: string }>;
};

export default async function TranslatePage({ params, searchParams }: Props) {
  const user = await requireUser();
  const { slug, locale } = await params;
  const sp = await searchParams;
  const filter = (FILTERS.some(([f]) => f === sp.filter) ? sp.filter : "todo") as StringFilter;
  const page = Math.max(1, Number(sp.page) || 1);
  const ctx = await guard(requireAccess(slug, user.id, "translate", locale));
  const list = await listStrings(slug, user.id, locale, { filter, search: sp.q, page });
  const base = `/projects/${slug}/translate/${locale}`;
  const href = (o: Record<string, string | number | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ filter, q: sp.q, page, ...o })) if (v !== undefined && v !== "") q.set(k, String(v));
    return `${base}?${q}`;
  };

  return (
    <>
      <p className="small">
        <Link href={`/projects/${slug}`}>← {ctx.project.name}</Link>
      </p>
      <h1>
        {localeLabel(locale)} <span className="muted">({locale})</span>
      </h1>
      <Flash error={sp.error} ok={sp.ok} />
      <nav className="tabs" aria-label="Filter">
        {FILTERS.map(([f, label]) => (
          <Link key={f} href={href({ filter: f, page: 1 })} aria-current={f === filter ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      <form method="get" action={base} className="row" style={{ marginBottom: 12 }}>
        <input type="hidden" name="filter" value={filter} />
        <input name="q" defaultValue={sp.q} placeholder="Search key, source or translation" style={{ flex: 1 }} />
        <button className="secondary" type="submit">
          Search
        </button>
      </form>
      <p className="small muted">
        {list.total} strings · page {list.page}/{list.pageCount} · Ctrl+Enter saves
      </p>
      <div className="card" style={{ padding: 0 }}>
        {list.rows.length === 0 && <p style={{ padding: 16 }}>Nothing here. 🎉</p>}
        {list.rows.map((row) => (
          <Editor
            key={row.id}
            slug={slug}
            locale={locale}
            row={row}
            canReview={can(ctx.membership.role, "review")}
            canManage={can(ctx.membership.role, "manageProject")}
            backPath={href({})}
          />
        ))}
      </div>
      <div className="row" style={{ marginTop: 12, justifyContent: "space-between" }}>
        {list.page > 1 ? <Link href={href({ page: list.page - 1 })}>← Previous</Link> : <span />}
        {list.page < list.pageCount ? <Link href={href({ page: list.page + 1 })}>Next →</Link> : <span />}
      </div>
    </>
  );
}
