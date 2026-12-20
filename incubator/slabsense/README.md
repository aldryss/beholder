# Slabsense

Know before you grade. Two photos of a trading card → measured centering (in millimetres), corner and edge wear, grade odds for PSA, BGS, CGC and SGC, and the expected gain of grading versus selling raw — including the probability of losing money.

Specifications (French): [`docs/specs-fonctionnelles.md`](docs/specs-fonctionnelles.md), [`docs/specs-techniques.md`](docs/specs-techniques.md), [`docs/adr/`](docs/adr/), [`docs/roadmap.md`](docs/roadmap.md).

> Estimates, not guarantees. Grading companies' fee tables in `web/src/lib/grading/companies.ts` are dated samples and must be verified before production.

## Layout

| Directory | Description |
|---|---|
| [`vision/`](vision) | Python 3.13 + FastAPI + OpenCV worker: card detection, perspective correction, centering, wear, photo quality. Measurements only. |
| [`web/`](web) | Next.js 16 + Prisma app: grade model (`src/lib/grading`), expected-value decisions, batch submissions, credits and Stripe. |

## Getting started

Requirements: Node.js 22, pnpm 10, Python 3.11+, PostgreSQL 16 (or Docker).

```bash
docker compose up -d                       # PostgreSQL + vision worker on :8000
cd web
pnpm install
cp .env.example .env                       # AUTH_SECRET, VISION_TOKEN (same as compose)
pnpm db:migrate
pnpm dev                                   # http://localhost:3000
```

Vision worker without Docker:

```bash
cd vision
python -m venv .venv && .venv/bin/pip install -e ".[dev]"
VISION_TOKEN=change-me-vision-token .venv/bin/uvicorn slabsense_vision.api:app --port 8000
```

## Tests

```bash
cd vision && .venv/bin/pytest -q           # 19 tests on synthetic photos with known geometry
cd web && pnpm typecheck && pnpm test      # 27 tests (unit + PostgreSQL integration, *_test database)
```

## License

Proprietary — all rights reserved.
