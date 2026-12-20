import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");
// Integration tests always run against the dedicated test database.
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.AUTH_SECRET ??= "test-secret-test-secret-test-secret-123";
process.env.STORAGE_DIR = "./storage-test";
