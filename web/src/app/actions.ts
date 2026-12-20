"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { COMPANY_IDS, GRADES, type CompanyId } from "@/lib/grading/companies";
import { AppError } from "@/server/errors";
import { errorMessage } from "@/server/http";
import { requireUser } from "@/server/session";
import { createPackCheckout } from "@/server/services/billing";
import { createCard, deleteCard, reanalyze, recordOutcome, setPrices, updateCard } from "@/server/services/cards";
import type { PackId } from "@/server/services/credits";
import { addCard, createSubmission, removeCard, setStatus } from "@/server/services/submissions";
import { updateSettings } from "@/server/services/users";

async function run(path: string, fn: () => Promise<string | void>): Promise<never> {
  let ok: string | void;
  try {
    ok = await fn();
  } catch (e) {
    const msg = errorMessage(e);
    if (!msg) throw e;
    redirect(`${path}?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath(path);
  redirect(ok ? `${path}?ok=${encodeURIComponent(ok)}` : path);
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** Money typed as "12.50" → 1250 cents; empty → null. */
const money = (f: FormData, k: string): number | null => {
  const v = str(f, k).replace(",", ".");
  if (v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new AppError("VALIDATION", `Invalid amount for ${k}`);
  return Math.round(n * 100);
};

async function photo(f: FormData, k: string, required: boolean): Promise<Buffer | null> {
  const file = f.get(k);
  if (!(file instanceof File) || file.size === 0) {
    if (required) throw new AppError("VALIDATION", "A front photo is required");
    return null;
  }
  return Buffer.from(await file.arrayBuffer());
}

export async function createCardAction(form: FormData) {
  const user = await requireUser();
  let id: string;
  try {
    const card = await createCard(
      user.id,
      { name: str(form, "name"), setName: str(form, "setName"), number: str(form, "number"), rawValueCents: money(form, "raw") },
      { front: (await photo(form, "front", true))!, back: await photo(form, "back", false) },
    );
    id = card.id;
  } catch (e) {
    const msg = errorMessage(e);
    if (!msg) throw e;
    redirect(`/cards?error=${encodeURIComponent(msg)}`);
  }
  redirect(`/cards/${id}`);
}

export async function updateCardAction(cardId: string, form: FormData) {
  const user = await requireUser();
  await run(`/cards/${cardId}`, async () => {
    await updateCard(user.id, cardId, {
      name: str(form, "name"),
      setName: str(form, "setName"),
      number: str(form, "number"),
      rawValueCents: money(form, "raw"),
      crease: form.get("crease") === "on",
      surfaceScratches: form.get("surfaceScratches") === "on",
      printLines: form.get("printLines") === "on",
      stainsOrDents: form.get("stainsOrDents") === "on",
    });
    return "Saved";
  });
}

export async function pricesAction(cardId: string, form: FormData) {
  const user = await requireUser();
  await run(`/cards/${cardId}`, async () => {
    const rows = COMPANY_IDS.flatMap((company) =>
      GRADES.filter((g) => g >= 7).map((grade) => ({ company, grade, valueCents: money(form, `${company}-${grade}`) })),
    );
    await setPrices(user.id, cardId, rows);
    return "Prices saved";
  });
}

export async function reanalyzeAction(cardId: string, form: FormData) {
  const user = await requireUser();
  await run(`/cards/${cardId}`, async () => {
    await reanalyze(user.id, cardId, { front: (await photo(form, "front", true))!, back: await photo(form, "back", false) });
    return "New photos analysed";
  });
}

export async function outcomeAction(cardId: string, form: FormData) {
  const user = await requireUser();
  await run(`/cards/${cardId}`, async () => {
    await recordOutcome(user.id, cardId, { company: str(form, "company") as CompanyId, grade: Number(str(form, "grade")), certNumber: str(form, "cert") });
    return "Thanks! This grade improves future estimates.";
  });
}

export async function deleteCardAction(cardId: string) {
  const user = await requireUser();
  await deleteCard(user.id, cardId);
  redirect("/cards");
}

export async function createSubmissionAction(form: FormData) {
  const user = await requireUser();
  let id: string;
  try {
    id = (
      await createSubmission(user.id, {
        name: str(form, "name"),
        company: str(form, "company") as CompanyId,
        tierId: str(form, "tierId"),
        shipmentCents: money(form, "shipment") ?? 0,
      })
    ).id;
  } catch (e) {
    const msg = errorMessage(e);
    if (!msg) throw e;
    redirect(`/submissions?error=${encodeURIComponent(msg)}`);
  }
  redirect(`/submissions/${id}`);
}

export async function addToSubmissionAction(submissionId: string, form: FormData) {
  const user = await requireUser();
  await run(`/submissions/${submissionId}`, () => addCard(user.id, submissionId, str(form, "cardId")));
}

export async function removeFromSubmissionAction(submissionId: string, cardId: string) {
  const user = await requireUser();
  await run(`/submissions/${submissionId}`, () => removeCard(user.id, submissionId, cardId));
}

export async function submissionStatusAction(submissionId: string, status: "SENT" | "RETURNED") {
  const user = await requireUser();
  await run(`/submissions/${submissionId}`, () => setStatus(user.id, submissionId, status).then(() => undefined));
}

export async function settingsAction(form: FormData) {
  const user = await requireUser();
  await run("/account", async () => {
    await updateSettings(user.id, {
      currency: str(form, "currency") as "USD",
      sellFeeRate: Number(str(form, "sellFee")) / 100,
      shippingPerCardCents: money(form, "shipping") ?? 0,
      minGainCents: money(form, "minGain") ?? 0,
      trainingConsent: form.get("trainingConsent") === "on",
    });
    return "Settings saved";
  });
}

export async function buyPackAction(form: FormData) {
  const user = await requireUser();
  let url: string;
  try {
    url = await createPackCheckout(user.id, str(form, "pack") as PackId);
  } catch (e) {
    const msg = errorMessage(e);
    if (!msg) throw e;
    redirect(`/account?error=${encodeURIComponent(msg)}`);
  }
  redirect(url);
}
