"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AppError } from "@/server/errors";
import { errorMessage } from "@/server/http";
import { requireUser } from "@/server/session";
import { createCheckoutSession, createPortalSession, type Interval, type PaidPlan } from "@/server/services/billing";
import { createInvite, revokeInvite } from "@/server/services/invites";
import { addLocale, createProject, removeLocale, removeMember, updateMember } from "@/server/services/projects";
import {
  importSource,
  importTranslations,
  reviewTranslation,
  saveTranslation,
  setScreenshot,
  updateKeyContext,
  type SaveResult,
} from "@/server/services/strings";
import { createApiToken, revokeApiToken } from "@/server/services/tokens";

/** Run a mutation and come back to `path` with an `error` or `ok` query parameter. */
async function run(path: string, fn: () => Promise<string | void>): Promise<never> {
  // `path` may already carry a query string (editor filters); drop stale flash messages from it.
  const url = new URL(path, "http://local");
  url.searchParams.delete("error");
  url.searchParams.delete("ok");
  const withParam = (k: string, v: string) => {
    url.searchParams.set(k, v);
    return `${url.pathname}${url.search}`;
  };
  let ok: string | void;
  try {
    ok = await fn();
  } catch (e) {
    const msg = errorMessage(e);
    if (!msg) throw e;
    redirect(withParam("error", msg));
  }
  revalidatePath(url.pathname);
  redirect(ok ? withParam("ok", ok) : `${url.pathname}${url.search}`);
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const list = (f: FormData, k: string) =>
  str(f, k)
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

async function fileContent(f: FormData, k: string) {
  const file = f.get(k);
  if (!(file instanceof File) || file.size === 0) throw new AppError("VALIDATION", "Choose a file to upload");
  return { name: file.name, content: await file.text() };
}

export async function createProjectAction(form: FormData) {
  const user = await requireUser();
  let slug: string;
  try {
    const p = await createProject(user.id, {
      name: str(form, "name"),
      sourceLocale: str(form, "sourceLocale"),
      targetLocales: list(form, "targetLocales"),
    });
    slug = p.slug;
  } catch (e) {
    const msg = errorMessage(e);
    if (!msg) throw e;
    redirect(`/projects?error=${encodeURIComponent(msg)}`);
  }
  redirect(`/projects/${slug}`);
}

export async function importSourceAction(slug: string, form: FormData) {
  const user = await requireUser();
  await run(`/projects/${slug}`, async () => {
    const r = await importSource(slug, user.id, await fileContent(form, "file"), {
      format: str(form, "format") || undefined,
      archiveMissing: form.get("archiveMissing") === "on",
    });
    const extra = r.translationsImported ? `, ${r.translationsImported} translations` : "";
    return `Imported (${r.format}): ${r.created} added, ${r.updated} changed, ${r.unchanged} unchanged, ${r.archived} archived${extra}`;
  });
}

export async function importTranslationsAction(slug: string, form: FormData) {
  const user = await requireUser();
  await run(`/projects/${slug}`, async () => {
    const r = await importTranslations(slug, user.id, str(form, "locale"), await fileContent(form, "file"), {
      format: str(form, "format") || undefined,
      overwrite: form.get("overwrite") === "on",
      status: form.get("approved") === "on" ? "APPROVED" : "NEEDS_REVIEW",
    });
    return `${r.imported} translations imported${r.unknownKeys ? `, ${r.unknownKeys} unknown keys skipped` : ""}`;
  });
}

export async function addLocaleAction(slug: string, form: FormData) {
  const user = await requireUser();
  await run(`/projects/${slug}`, () => addLocale(slug, user.id, str(form, "locale")));
}

export async function removeLocaleAction(slug: string, locale: string) {
  const user = await requireUser();
  await run(`/projects/${slug}`, () => removeLocale(slug, user.id, locale));
}

/** Editor actions return data instead of redirecting. */
export async function saveTranslationAction(slug: string, keyId: string, locale: string, text: string): Promise<SaveResult | { error: string }> {
  const user = await requireUser();
  try {
    return await saveTranslation(slug, user.id, keyId, locale, text);
  } catch (e) {
    const msg = errorMessage(e);
    if (!msg) throw e;
    return { error: msg };
  }
}

export async function reviewAction(slug: string, keyId: string, locale: string, decision: "approve" | "reject"): Promise<{ error?: string; status?: string }> {
  const user = await requireUser();
  try {
    const t = await reviewTranslation(slug, user.id, keyId, locale, decision);
    return { status: t.status };
  } catch (e) {
    const msg = errorMessage(e);
    if (!msg) throw e;
    return { error: msg };
  }
}

export async function updateContextAction(slug: string, keyId: string, back: string, form: FormData) {
  const user = await requireUser();
  const max = str(form, "maxLength");
  await run(back, async () => {
    await updateKeyContext(slug, user.id, keyId, {
      description: str(form, "description"),
      maxLength: max ? Number(max) : null,
    });
    const shot = form.get("screenshot");
    if (shot instanceof File && shot.size > 0) await setScreenshot(slug, user.id, keyId, Buffer.from(await shot.arrayBuffer()));
    return "Context saved";
  });
}

export async function createInviteAction(slug: string, form: FormData) {
  const user = await requireUser();
  await run(`/projects/${slug}/settings`, async () => {
    const { url } = await createInvite(slug, user.id, {
      role: str(form, "role") as "TRANSLATOR",
      locales: form.getAll("locales").map(String),
    });
    return `Invite link (shown once): ${url}`;
  });
}

export async function revokeInviteAction(slug: string, inviteId: string) {
  const user = await requireUser();
  await run(`/projects/${slug}/settings`, () => revokeInvite(slug, user.id, inviteId));
}

export async function updateMemberAction(slug: string, memberId: string, form: FormData) {
  const user = await requireUser();
  await run(`/projects/${slug}/settings`, () =>
    updateMember(slug, user.id, memberId, { role: str(form, "role") as "TRANSLATOR", locales: form.getAll("locales").map(String) }).then(
      () => "Member updated",
    ),
  );
}

export async function removeMemberAction(slug: string, memberId: string) {
  const user = await requireUser();
  await run(`/projects/${slug}/settings`, () => removeMember(slug, user.id, memberId));
}

export async function createTokenAction(slug: string, form: FormData) {
  const user = await requireUser();
  await run(`/projects/${slug}/settings`, async () => {
    const { token } = await createApiToken(slug, user.id, { name: str(form, "name"), canWrite: form.get("canWrite") === "on" });
    return `New token (copy it now, it will not be shown again): ${token}`;
  });
}

export async function revokeTokenAction(slug: string, tokenId: string) {
  const user = await requireUser();
  await run(`/projects/${slug}/settings`, () => revokeApiToken(slug, user.id, tokenId));
}

export async function checkoutAction(slug: string, form: FormData) {
  const user = await requireUser();
  let url = "";
  try {
    url = await createCheckoutSession(slug, user.id, str(form, "plan") as PaidPlan, str(form, "interval") as Interval);
  } catch (e) {
    const msg = errorMessage(e);
    if (!msg) throw e;
    redirect(`/projects/${slug}/settings?error=${encodeURIComponent(msg)}`);
  }
  redirect(url);
}

export async function portalAction(slug: string) {
  const user = await requireUser();
  let url = "";
  try {
    url = await createPortalSession(slug, user.id);
  } catch (e) {
    const msg = errorMessage(e);
    if (!msg) throw e;
    redirect(`/projects/${slug}/settings?error=${encodeURIComponent(msg)}`);
  }
  redirect(url);
}
