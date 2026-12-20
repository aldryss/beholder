/**
 * Demo data: one owner (demo@babelforge.dev / demo-password-123), one translator, one project.
 * Run with `pnpm db:seed` against a development database.
 */
import { db } from "../src/server/db";
import { createProject } from "../src/server/services/projects";
import { importSource, saveTranslation } from "../src/server/services/strings";
import { registerUser } from "../src/server/services/users";

async function main() {
  if (await db.user.findUnique({ where: { email: "demo@babelforge.dev" } })) {
    console.log("Seed already applied.");
    return;
  }
  const owner = await registerUser({ email: "demo@babelforge.dev", name: "Demo Dev", password: "demo-password-123" });
  const translator = await registerUser({ email: "translator@babelforge.dev", name: "Lukas", password: "demo-password-123" });
  const project = await createProject(owner.id, { name: "Star Courier", sourceLocale: "en", targetLocales: ["fr", "de"] });
  await db.project.update({ where: { id: project.id }, data: { plan: "INDIE" } });
  await db.membership.create({ data: { projectId: project.id, userId: translator.id, role: "TRANSLATOR", locales: ["de"] } });
  await importSource(project.slug, owner.id, {
    name: "en.json",
    content: JSON.stringify({
      "menu.start": "Start",
      "menu.options": "Options",
      "menu.quit": "Quit",
      "hud.welcome": "Welcome back, {player}!",
      "hud.credits": "Credits: %d",
      "item.potion": "<b>Potion</b> restores %d HP.",
      "dialog.intro": "The station is silent.\nToo silent.",
    }),
  });
  const k = await db.stringKey.findFirstOrThrow({ where: { projectId: project.id, key: "menu.start" } });
  await saveTranslation(project.slug, owner.id, k.id, "fr", "Commencer");
  console.log(`Seeded project "${project.slug}". Sign in as demo@babelforge.dev / demo-password-123`);
}

main().finally(() => db.$disconnect());
