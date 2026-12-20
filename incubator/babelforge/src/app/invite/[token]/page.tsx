import Link from "next/link";
import { redirect } from "next/navigation";
import { localeLabel } from "@/lib/locales";
import { errorMessage } from "@/server/http";
import { getCurrentUser, requireUser } from "@/server/session";
import { acceptInvite, previewInvite } from "@/server/services/invites";

export const metadata = { title: "Join a project" };

async function accept(token: string) {
  "use server";
  const user = await requireUser();
  let target: string;
  try {
    const { slug } = await acceptInvite(token, user.id);
    target = `/projects/${slug}`;
  } catch (e) {
    const msg = errorMessage(e);
    if (!msg) throw e;
    target = `/invite/${token}?error=${encodeURIComponent(msg)}`;
  }
  redirect(target);
}

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const { error } = await searchParams;
  let preview;
  try {
    preview = await previewInvite(token);
  } catch (e) {
    return (
      <div className="auth">
        <h1>Invite unavailable</h1>
        <p className="muted">{errorMessage(e) ?? "This invite cannot be used."}</p>
      </div>
    );
  }
  const user = await getCurrentUser();
  const next = encodeURIComponent(`/invite/${token}`);
  return (
    <div className="auth">
      <h1>Join {preview.projectName}</h1>
      {error && <div className="alert error">{error}</div>}
      <p>
        You are invited as <strong>{preview.role.toLowerCase()}</strong>
        {preview.locales.length > 0 && <> for {preview.locales.map((l) => localeLabel(l)).join(", ")}</>}.
      </p>
      {user ? (
        <form action={accept.bind(null, token)}>
          <button type="submit">Join as {user.name}</button>
        </form>
      ) : (
        <div className="row">
          <Link className="button" href={`/register?next=${next}`}>
            Create an account
          </Link>
          <Link className="button secondary" href={`/login?next=${next}`}>
            Sign in
          </Link>
        </div>
      )}
    </div>
  );
}
