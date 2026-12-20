import Link from "next/link";
import { localeLabel } from "@/lib/locales";
import { can } from "@/lib/permissions";
import { PLAN_LIMITS } from "@/lib/plans";
import { db } from "@/server/db";
import { guard } from "@/server/page-guard";
import { requireUser } from "@/server/session";
import { requireAccess } from "@/server/services/access";
import { billingEnabled } from "@/server/services/billing";
import { listInvites } from "@/server/services/invites";
import { listApiTokens } from "@/server/services/tokens";
import { Flash } from "../../../Flash";
import {
  checkoutAction,
  createInviteAction,
  createTokenAction,
  portalAction,
  removeMemberAction,
  revokeInviteAction,
  revokeTokenAction,
  updateMemberAction,
} from "../../actions";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string; ok?: string; billing?: string }> };

const fmtLimit = (n: number) => (n === Infinity ? "unlimited" : n.toLocaleString("en"));

export default async function SettingsPage({ params, searchParams }: Props) {
  const user = await requireUser();
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await guard(requireAccess(slug, user.id, "manageProject"));
  const { project } = ctx;
  const isOwner = can(ctx.membership.role, "billing");
  const [members, invites, tokens] = await Promise.all([
    db.membership.findMany({ where: { projectId: project.id }, include: { user: { select: { name: true, email: true } } }, orderBy: { createdAt: "asc" } }),
    listInvites(slug, user.id),
    listApiTokens(slug, user.id),
  ]);

  return (
    <>
      <p className="small">
        <Link href={`/projects/${slug}`}>← {project.name}</Link>
      </p>
      <h1>Settings</h1>
      <Flash error={sp.error} ok={sp.ok} />
      {sp.billing === "success" && <div className="alert success">Thanks! Your plan will update in a few seconds.</div>}

      <h2>Members</h2>
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table>
          <thead>
            <tr>
              <th>Member</th>
              <th>Role and languages</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id}>
                <td>
                  {m.user.name}
                  <div className="small muted">{m.user.email}</div>
                </td>
                <td>
                  {m.role === "OWNER" ? (
                    "Owner"
                  ) : (
                    <form action={updateMemberAction.bind(null, slug, m.id)} className="row">
                      <select name="role" defaultValue={m.role} style={{ width: "auto" }}>
                        <option value="MANAGER">Manager</option>
                        <option value="REVIEWER">Reviewer</option>
                        <option value="TRANSLATOR">Translator</option>
                      </select>
                      {ctx.targetLocales.map((l) => (
                        <label key={l} className="row small" style={{ fontWeight: 400, margin: 0 }}>
                          <input type="checkbox" name="locales" value={l} defaultChecked={m.locales.includes(l)} /> {l}
                        </label>
                      ))}
                      <button className="secondary" type="submit">
                        Update
                      </button>
                    </form>
                  )}
                  {m.role !== "OWNER" && m.role !== "MANAGER" && m.locales.length === 0 && <div className="small muted">All languages</div>}
                </td>
                <td>
                  {m.role !== "OWNER" && (
                    <form action={removeMemberAction.bind(null, slug, m.id)}>
                      <button className="danger" type="submit">
                        Remove
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Invite links</h2>
      <p className="small muted">Share a link on your Discord. It works for up to 50 people and expires after 14 days.</p>
      <form action={createInviteAction.bind(null, slug)} className="card">
        <div className="row">
          <select name="role" defaultValue="TRANSLATOR" style={{ width: "auto" }}>
            <option value="TRANSLATOR">Translator</option>
            <option value="REVIEWER">Reviewer</option>
            <option value="MANAGER">Manager</option>
          </select>
          <span className="small muted">Restrict to:</span>
          {ctx.targetLocales.map((l) => (
            <label key={l} className="row small" style={{ fontWeight: 400, margin: 0 }}>
              <input type="checkbox" name="locales" value={l} /> {localeLabel(l)}
            </label>
          ))}
          <button type="submit">Create link</button>
        </div>
      </form>
      {invites.length > 0 && (
        <ul>
          {invites.map((i) => (
            <li key={i.id} className="row">
              <span>
                {i.role.toLowerCase()} · {i.locales.length ? i.locales.join(", ") : "all languages"} · {i.uses}/{i.maxUses} used · expires{" "}
                {i.expiresAt.toISOString().slice(0, 10)}
              </span>
              <form action={revokeInviteAction.bind(null, slug, i.id)}>
                <button className="danger" type="submit">
                  Revoke
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <h2>API tokens</h2>
      {ctx.limits.apiAccess ? (
        <>
          <form action={createTokenAction.bind(null, slug)} className="card row">
            <input name="name" placeholder="Token name, e.g. GitHub Actions" required style={{ flex: 1 }} />
            <label className="row small" style={{ fontWeight: 400, margin: 0 }}>
              <input type="checkbox" name="canWrite" /> Can import source
            </label>
            <button type="submit">Create token</button>
          </form>
          <ul>
            {tokens.map((t) => (
              <li key={t.id} className="row">
                <code>{t.prefix}…</code> {t.name} · {t.canWrite ? "read/write" : "read"} · last used {t.lastUsedAt?.toISOString().slice(0, 10) ?? "never"}
                <form action={revokeTokenAction.bind(null, slug, t.id)}>
                  <button className="danger" type="submit">
                    Revoke
                  </button>
                </form>
              </li>
            ))}
          </ul>
          <pre className="card small" style={{ overflowX: "auto" }}>
            {`curl -H "Authorization: Bearer $BABELFORGE_TOKEN" \\
  "${process.env.APP_URL ?? "http://localhost:3000"}/api/v1/projects/${slug}/export?locale=${ctx.targetLocales[0] ?? "fr"}&format=json-flat" -o out.json`}
          </pre>
        </>
      ) : (
        <p className="muted">API access is available on Indie and Studio plans.</p>
      )}

      {isOwner && (
        <>
          <h2>Plan and billing</h2>
          <div className="card">
            <p>
              Current plan: <strong>{project.plan.toLowerCase()}</strong> ({project.subscriptionStatus.toLowerCase().replace("_", " ")}) —{" "}
              {fmtLimit(ctx.limits.maxKeys)} strings, {fmtLimit(ctx.limits.maxTargetLocales)} languages, {fmtLimit(ctx.limits.maxMembers)} members.
            </p>
            {!billingEnabled() ? (
              <p className="muted small">Billing is not configured on this instance (STRIPE_SECRET_KEY is empty).</p>
            ) : (
              <div className="row">
                {(["INDIE", "STUDIO"] as const)
                  .filter((plan) => plan !== project.plan)
                  .map((plan) =>
                    (["monthly", "yearly"] as const).map((interval) => (
                      <form key={plan + interval} action={checkoutAction.bind(null, slug)}>
                        <input type="hidden" name="plan" value={plan} />
                        <input type="hidden" name="interval" value={interval} />
                        <button type="submit" className={interval === "yearly" ? "secondary" : undefined}>
                          {plan.toLowerCase()} · {interval} ({fmtLimit(PLAN_LIMITS[plan].maxKeys)} strings)
                        </button>
                      </form>
                    )),
                  )}
                {project.stripeCustomerId && (
                  <form action={portalAction.bind(null, slug)}>
                    <button type="submit" className="secondary">
                      Invoices and cancellation
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}
