import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { addLocale, localeStats } from "@/server/services/projects";
import {
  exportFile,
  importSource,
  importTranslations,
  listStrings,
  reviewTranslation,
  saveTranslation,
  updateKeyContext,
} from "@/server/services/strings";
import { authenticate } from "@/server/services/users";
import { addMember, json, makeProject, makeUser, resetDb, setPlan } from "./helpers";

beforeEach(resetDb);

async function keyId(projectId: string, key: string) {
  return (await db.stringKey.findFirstOrThrow({ where: { projectId, key } })).id;
}

describe("accounts", () => {
  it("authenticates with the right password only", async () => {
    const u = await makeUser("maya");
    await expect(authenticate(u.email, "correct horse battery")).resolves.toMatchObject({ id: u.id });
    await expect(authenticate(u.email, "wrong password!")).rejects.toThrow(AppError);
    await expect(authenticate("nobody@example.com", "whatever")).rejects.toThrow(AppError);
  });
});

describe("full translation workflow", () => {
  it("import → translate → review → re-import makes stale → export", async () => {
    const owner = await makeUser("maya");
    const translator = await makeUser("lukas");
    const reviewer = await makeUser("ines");
    const p = await makeProject(owner.id);
    await addMember(p.id, translator.id, "TRANSLATOR", ["fr"]);
    await addMember(p.id, reviewer.id, "REVIEWER", ["fr"]);

    const r1 = await importSource(p.slug, owner.id, json({ "menu.start": "Start", "menu.quit": "Quit", hello: "Hello {name}!" }));
    expect(r1).toMatchObject({ format: "json-flat", created: 3, updated: 0, archived: 0 });

    const helloId = await keyId(p.id, "hello");
    // Blocking QA error: missing placeholder.
    const bad = await saveTranslation(p.slug, translator.id, helloId, "fr", "Bonjour !");
    expect(bad.saved).toBe(false);
    expect(bad.issues.map((i) => i.code)).toContain("placeholder_missing");

    const ok = await saveTranslation(p.slug, translator.id, helloId, "fr", "Bonjour {name} !");
    expect(ok).toMatchObject({ saved: true, status: "NEEDS_REVIEW" });

    // Translator restricted to fr cannot touch de.
    await expect(saveTranslation(p.slug, translator.id, helloId, "de", "Hallo {name}!")).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Translators cannot review.
    await expect(reviewTranslation(p.slug, translator.id, helloId, "fr", "approve")).rejects.toMatchObject({ code: "FORBIDDEN" });

    await reviewTranslation(p.slug, reviewer.id, helloId, "fr", "approve");
    let stats = await localeStats(p.id, ["fr", "de"]);
    expect(stats[0]).toMatchObject({ locale: "fr", total: 3, translated: 1, approved: 1, stale: 0 });

    // Patch 1.1: source changed for hello, quit removed, new key added.
    const r2 = await importSource(p.slug, owner.id, json({ "menu.start": "Start", hello: "Hi {name}!", "menu.options": "Options" }));
    expect(r2).toMatchObject({ created: 1, updated: 1, unchanged: 1, archived: 1 });
    stats = await localeStats(p.id, ["fr"]);
    expect(stats[0]).toMatchObject({ total: 3, translated: 1, stale: 1 });

    // Stale strings come first in the "todo" filter.
    const todo = await listStrings(p.slug, translator.id, "fr", { filter: "todo" });
    expect(todo.total).toBe(3);
    expect(todo.rows[0]).toMatchObject({ key: "hello", translation: { stale: true, status: "APPROVED" } });

    // Export keeps the stale translation and falls back to source for the rest.
    const exp = await exportFile(p.slug, owner.id, { locale: "fr", format: "json-flat" });
    expect(JSON.parse(exp.body)).toEqual({ "menu.start": "Start", hello: "Bonjour {name} !", "menu.options": "Options" });
    expect(exp.fileName).toBe("my-game.fr.json");

    const approvedOnly = await exportFile(p.slug, owner.id, { locale: "fr", format: "json-flat", onlyApproved: true, fallback: "omit" });
    expect(Object.keys(JSON.parse(approvedOnly.body))).toEqual(["hello"]);

    // Reviewer edit of an approved translation keeps it approved and clears staleness.
    const edited = await saveTranslation(p.slug, reviewer.id, helloId, "fr", "Salut {name} !");
    expect(edited).toMatchObject({ saved: true, status: "APPROVED" });
    stats = await localeStats(p.id, ["fr"]);
    expect(stats[0]!.stale).toBe(0);

    // Re-adding an archived key restores it with its history.
    const r3 = await importSource(p.slug, owner.id, json({ "menu.start": "Start", hello: "Hi {name}!", "menu.options": "Options", "menu.quit": "Quit" }));
    expect(r3).toMatchObject({ created: 0, archived: 0 });
    expect((await db.stringKey.findFirstOrThrow({ where: { projectId: p.id, key: "menu.quit" } })).archivedAt).toBeNull();
  });

  it("enforces max length on save and lets managers edit context", async () => {
    const owner = await makeUser("maya");
    const p = await makeProject(owner.id);
    await importSource(p.slug, owner.id, json({ play: "Play" }));
    const id = await keyId(p.id, "play");
    await updateKeyContext(p.slug, owner.id, id, { maxLength: 6, description: "Big button on title screen" });
    const res = await saveTranslation(p.slug, owner.id, id, "de", "Spielen!!");
    expect(res.saved).toBe(false);
    expect(res.issues[0]!.code).toBe("max_length");
  });

  it("imports CSV with translations and existing translation files", async () => {
    const owner = await makeUser("maya");
    const p = await makeProject(owner.id);
    const csv = "keys,en,fr,de\nA,Apple,Pomme,\nB,Banana,,Banane\n";
    const r = await importSource(p.slug, owner.id, { name: "game.csv", content: csv });
    expect(r).toMatchObject({ format: "csv-godot", created: 2, translationsImported: 2 });

    const po = 'msgid "A"\nmsgstr "Pomme verte"\n\nmsgid "UNKNOWN"\nmsgstr "x"\n';
    const t = await importTranslations(p.slug, owner.id, "fr", { name: "fr.po", content: po }, { overwrite: true, status: "APPROVED" });
    expect(t).toEqual({ imported: 1, unknownKeys: 1 });

    const all = await exportFile(p.slug, owner.id, { locale: "all", format: "csv-godot" });
    // Target locales are ordered alphabetically after the source locale.
    expect(all.body).toBe("keys,en,de,fr\r\nA,Apple,Apple,Pomme verte\r\nB,Banana,Banane,Banana\r\n");
  });
});

describe("access control and plan limits", () => {
  it("hides projects from non-members", async () => {
    const owner = await makeUser("maya");
    const stranger = await makeUser("eve");
    const p = await makeProject(owner.id);
    await expect(importSource(p.slug, stranger.id, json({ a: "A" }))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(listStrings(p.slug, stranger.id, "fr")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("limits target locales and keys on Free, lifts them on Indie", async () => {
    const owner = await makeUser("maya");
    const p = await makeProject(owner.id, ["fr", "de"]);
    await expect(addLocale(p.slug, owner.id, "es")).rejects.toMatchObject({ code: "PLAN_LIMIT" });

    const many = Object.fromEntries(Array.from({ length: 501 }, (_, i) => [`k${i}`, `Text ${i}`]));
    await expect(importSource(p.slug, owner.id, json(many))).rejects.toMatchObject({ code: "PLAN_LIMIT" });

    await setPlan(p.id, "INDIE");
    await addLocale(p.slug, owner.id, "es");
    await expect(importSource(p.slug, owner.id, json(many))).resolves.toMatchObject({ created: 501 });
  });

  it("rejects invalid files with a readable error", async () => {
    const owner = await makeUser("maya");
    const p = await makeProject(owner.id);
    await expect(importSource(p.slug, owner.id, { name: "en.json", content: "{oops" })).rejects.toMatchObject({
      code: "VALIDATION",
      message: expect.stringMatching(/Invalid JSON/),
    });
  });
});
