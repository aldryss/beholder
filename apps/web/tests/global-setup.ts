import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

/** Apply pending migrations to the test database once per run (non-destructive). */
export default function setup() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL must be set to run integration tests");
  if (!/_test(\?|$)/.test(url)) throw new Error("TEST_DATABASE_URL must point to a database whose name ends with _test");
  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: url },
    stdio: "inherit",
  });
}
