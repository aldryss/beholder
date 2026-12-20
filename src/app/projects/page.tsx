import Link from "next/link";
import { requireUser } from "@/server/session";
import { listProjectsForUser } from "@/server/services/projects";
import { Flash } from "../Flash";
import { createProjectAction } from "./actions";

export const metadata = { title: "Projects" };

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const [projects, { error }] = await Promise.all([listProjectsForUser(user.id), searchParams]);
  return (
    <>
      <h1>Your games</h1>
      <Flash error={error} />
      {projects.length === 0 ? (
        <p className="muted">No project yet. Create your first one below.</p>
      ) : (
        <div className="grid">
          {projects.map((p) => (
            <Link key={p.id} href={`/projects/${p.slug}`} className="card" style={{ textDecoration: "none", color: "inherit" }}>
              <strong>{p.name}</strong>
              <div className="small muted">
                {p.memberships[0]?.role.toLowerCase()} · {p._count.locales} languages · {p.plan.toLowerCase()}
              </div>
            </Link>
          ))}
        </div>
      )}
      <h2>New project</h2>
      <form action={createProjectAction} className="card" style={{ maxWidth: 520 }}>
        <label htmlFor="name">Game name</label>
        <input id="name" name="name" required maxLength={80} />
        <label htmlFor="sourceLocale">Source language</label>
        <input id="sourceLocale" name="sourceLocale" defaultValue="en" required placeholder="en" />
        <label htmlFor="targetLocales">Target languages</label>
        <input id="targetLocales" name="targetLocales" placeholder="fr, de" />
        <p className="small muted">Language codes such as fr, de, pt-BR, zh-Hans. The Free plan includes 2 target languages.</p>
        <button type="submit">Create project</button>
      </form>
    </>
  );
}
