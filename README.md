# Conflux

The event app for conventions (anime, gaming, tabletop, comics, festivals): live schedule, favorites, venue map, exhibitors and push notifications when a panel moves. Offline-first, no attendee account, pay per event.

Specifications (French): [`docs/specs-fonctionnelles.md`](docs/specs-fonctionnelles.md), [`docs/specs-techniques.md`](docs/specs-techniques.md), [`docs/adr/`](docs/adr/), [`docs/roadmap.md`](docs/roadmap.md).

## Monorepo

| Package | Description |
|---|---|
| [`packages/core`](packages/core) | Pure TypeScript shared by every client: time zones, conflicts, schedule diffs, `.ics`, CSV import, plans, public snapshot schema |
| [`apps/web`](apps/web) | Next.js 16: organizer back-office, attendee PWA (`/e/<slug>`), public API, crons, Stripe webhook |
| [`apps/mobile`](apps/mobile) | Expo SDK 54 attendee app (expo-router, offline cache, push notifications) |

## Getting started

Requirements: Node.js 22, pnpm 10, PostgreSQL 16.

```bash
pnpm install
cp apps/web/.env.example apps/web/.env      # edit DATABASE_URL, AUTH_SECRET, CRON_SECRET
createdb conflux && createdb conflux_test
pnpm --filter @conflux/web db:migrate
pnpm --filter @conflux/web db:seed          # demo: demo@conflux.dev / demo-password-123, event /e/demo-con
pnpm dev                                    # http://localhost:3000
```

Mobile (requires the web app reachable from the device):

```bash
# set expo.extra.apiBaseUrl in apps/mobile/app.json (e.g. your LAN IP) and expo.extra.eas.projectId for push
pnpm --filter @conflux/mobile start
```

Push notifications are sent by a cron hitting `POST /api/cron/push` with `Authorization: Bearer $CRON_SECRET` every minute.

## Tests

```bash
pnpm typecheck
pnpm test        # core unit tests, web integration tests (PostgreSQL, *_test database), mobile client tests
```

## License

Proprietary — all rights reserved.
