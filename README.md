# Babelforge

Community localization for indie games: import your string file, let volunteer translators work with in-game context, and pull clean files back into your build.

- **Game formats**: flat and nested JSON, gettext PO, Godot CSV, Unity Localization CSV
- **Context**: per-string descriptions, screenshots, UI character limits
- **No broken builds**: placeholder (`{name}`, `%d`, `{{x}}`…) and rich-text tag checks, live in the editor and enforced on save
- **Patch-friendly**: re-import the source and changed strings are flagged as outdated
- **Community-first**: invite links per role and language, unlimited volunteers on paid plans
- **CI-ready**: per-project API tokens

Product and technical specifications (French): [`docs/specs-fonctionnelles.md`](docs/specs-fonctionnelles.md), [`docs/specs-techniques.md`](docs/specs-techniques.md), [`docs/adr/`](docs/adr/), [`docs/roadmap.md`](docs/roadmap.md).

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Prisma 6 · PostgreSQL 16 · Stripe · Vitest

## Getting started

Requirements: Node.js 22, pnpm 10, PostgreSQL 16.

```bash
pnpm install
cp .env.example .env            # then edit DATABASE_URL and AUTH_SECRET
createdb babelforge && createdb babelforge_test
pnpm db:migrate                 # apply migrations to the dev database
pnpm db:seed                    # optional demo data: demo@babelforge.dev / demo-password-123
pnpm dev                        # http://localhost:3000
```

## Tests

```bash
pnpm typecheck
pnpm test        # unit + integration (needs TEST_DATABASE_URL, name must end with _test)
```

Integration tests run against a real PostgreSQL database: migrations are applied with `prisma migrate deploy` and tables are truncated between tests.

## CI API

```bash
curl -H "Authorization: Bearer $BABELFORGE_TOKEN" \
  "https://app.example.com/api/v1/projects/my-game/export?locale=fr&format=po" -o fr.po

curl -X POST -H "Authorization: Bearer $BABELFORGE_TOKEN" --data-binary @en.json \
  "https://app.example.com/api/v1/projects/my-game/import?fileName=en.json"
```

## Project layout

```
src/lib/        pure logic (formats, QA checks, sync planning, plans, permissions) — shared with the browser
src/server/     database, auth, storage, services (all access control lives here)
src/app/        Next.js pages, server actions and route handlers
tests/          unit and integration tests
docs/           specifications (FR)
```

## License

Proprietary — all rights reserved.
