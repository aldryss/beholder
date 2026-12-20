# Conflux — Spécifications techniques

> Reflète l'état du code du MVP. Décisions structurantes : [`adr/`](adr/).

## 1. Architecture

```
                ┌──────────────── packages/core (TypeScript pur) ────────────────┐
                │ fuseaux horaires · conflits · diff de session · .ics · CSV      │
                │ plans · schéma de l'instantané public (zod) · favoris           │
                └───────────────┬───────────────────────────────┬─────────────────┘
                                │                               │
 Organisateurs ──► apps/web (Next.js 16)                apps/mobile (Expo SDK 54)
                   ├─ back-office (Server Components + Actions)   ├─ expo-router (onglets)
                   ├─ PWA visiteurs /e/[slug] (+ service worker)  ├─ cache AsyncStorage
                   ├─ API publique /api/public/events/*  ◄────────┤  (ETag / 304)
                   ├─ crons /api/cron/push, /api/cron/archive     └─ expo-notifications
                   └─ webhook Stripe
                        │
                        ├─► PostgreSQL 16 (Prisma 6)
                        ├─► Expo Push Service ──► APNs / FCM
                        └─► Stripe (Checkout paiement unique, Tax)
```

Monorepo pnpm : `packages/core` est consommé **en source** par Next (`transpilePackages`) et par Metro (`watchFolders`). Une seule implémentation de la logique horaire pour le back-office, la PWA et l'app.

### 1.1 Stack

| Couche | Choix | Version |
|---|---|---|
| Runtime serveur | Node.js | 22 LTS |
| Web | Next.js App Router, React | 16.x / 19.x |
| Mobile | Expo, React Native (New Architecture), expo-router | SDK 54 / RN 0.81 / 6.x |
| ORM / BDD | Prisma / PostgreSQL | 6.19 / 16 |
| Validation | Zod (schéma partagé client/serveur) | 4.x |
| Push | Expo Push Service | API v2 |
| Paiement | Stripe Checkout `mode: payment` + Stripe Tax | SDK 23 |
| QR codes | `qrcode` | 1.x |
| Tests | Vitest | 3.x |

## 2. Organisation du code

```
packages/core/src/
  time.ts        conversions heure locale ⇄ UTC par Intl (DST-safe), jours
  schedule.ts    détection de conflits (balayage trié), now/next, groupement par jour local
  changes.ts     diff « visiteur » entre deux versions d'une session → message de notification
  ics.ts         export RFC 5545 (échappement, pliage à 75 octets UTF-8)
  csv.ts         import de tableur (séparateur auto, alias FR/EN, formats de dates FR)
  plans.ts       limites, blocages de publication, offre recommandée
  snapshot.ts    schéma zod de l'instantané public + enregistrement d'appareil
  favorites.ts   logique des favoris indépendante du stockage
apps/web/
  prisma/        schéma, migrations, seed
  src/server/    db, auth, erreurs, cron, services/ (contrôle d'accès systématique)
  src/app/(organizer)/   back-office
  src/app/e/[slug]/      PWA visiteurs
  src/app/api/           API publique, crons, webhook, QR, export analytics
  public/sw.js           service worker
apps/mobile/
  app/           écrans expo-router
  src/           EventProvider (état, rafraîchissement, favoris), snapshot-client (testable sous Node), push
```

## 3. Modèle de données

| Table | Rôle | Notes |
|---|---|---|
| `User`, `Organization`, `OrgMember` | Comptes organisateurs | rôles `OWNER` / `EDITOR` |
| `Event` | Un événement | `timezone` IANA, `startDate`/`endDate` en dates locales, `plan`, `status`, **`contentVersion`** |
| `Room`, `Track`, `Speaker` | Référentiels par événement | noms uniques par événement (rapprochement à l'import CSV) |
| `Session` | Programme | `startsAt`/`endsAt` en UTC, `status`, `isFull`, `tags[]` |
| `SessionSpeaker` | N–N | |
| `Exhibitor`, `Announcement` | Contenu | |
| `SessionChange` | Flux des changements | conservé même si la session est supprimée |
| `Device` | Appareil visiteur anonyme | id UUID généré sur l'appareil, `pushToken?`, `favoriteSessionIds[]`, `pushDisabledAt` |
| `PushMessage` | **Outbox** des notifications | `PENDING` → `SENT` / `FAILED`, `attempts` |
| `StripeEvent` | Idempotence | |

### 3.1 `contentVersion`

Toute mutation de contenu visible incrémente `Event.contentVersion` **dans la même transaction** (`touch()`). C'est la source de l'`ETag` de l'instantané public : impossible de servir une version périmée avec un ETag à jour.

### 3.2 Heures

- Saisie et affichage en heure locale de l'événement ; stockage UTC.
- `zonedToUtc` résout les heures inexistantes (passage à l'heure d'été) vers l'instant suivant et les heures ambiguës (retour à l'heure d'hiver) vers la première occurrence.
- Une fin antérieure au début (saisie `23:00 → 01:00`) signifie « le lendemain ». Fin = début est une erreur.
- Les clients affichent toujours dans le fuseau de l'événement, pas dans celui du téléphone (un visiteur étranger voit l'heure du lieu).

## 4. Flux clés

### 4.1 Modification d'une session publiée

```
updateSession / setSessionFlags / deleteSession   (une transaction)
 ├─ état avant
 ├─ écriture
 ├─ diffSession(avant, après, fuseau) → null si rien d'utile pour le visiteur
 ├─ SessionChange (flux)
 ├─ si offre avec push : PushMessage pour chaque Device ayant la session en favori
 └─ touch() → contentVersion + 1
```

La notification n'est jamais envoyée dans la requête de l'organisateur : `/api/cron/push` (chaque minute) vide l'outbox.

### 4.2 Envoi des notifications

- Lots de 100 (limite Expo), 1 000 messages max par exécution.
- Échec global (réseau, 5xx) : `attempts + 1`, reste `PENDING` jusqu'à 3 tentatives.
- Ticket `DeviceNotRegistered` : message `FAILED` et appareil désactivé ; un nouveau jeton réactive l'appareil.
- Hypothèse MVP : une seule instance du cron. Passage multi-workers : `SELECT … FOR UPDATE SKIP LOCKED` sur `PushMessage`.
- [V1] Lecture des *receipts* Expo (seconde étape de confirmation de livraison).

### 4.3 Instantané public et hors ligne

- `GET /api/public/events/:slug` : document unique (événement, salles, thématiques, intervenants, sessions, exposants, annonces, changements).
- `ETag: "v<contentVersion>"` ; `If-None-Match` identique → **304** après une seule lecture indexée.
- `Cache-Control: public, max-age=30, stale-while-revalidate=300` : absorbable par un CDN le jour J.
- PWA : rendu serveur initial, puis cache `localStorage` + service worker (réseau d'abord, cache en secours) ; rafraîchissement toutes les 5 min et au retour au premier plan.
- Mobile : cache AsyncStorage affiché immédiatement puis revalidation ; schéma inconnu (`schemaVersion` supérieur) → on garde le cache et on invite à mettre l'app à jour.

### 4.4 Import CSV

Analyse complète en mémoire (`parseSessionsCsv`), **aucune écriture si une ligne est invalide**, puis une transaction qui crée salles/thématiques/intervenants manquants (rapprochement insensible à la casse) et les sessions. Mode « remplacer » interdit sur un événement publié.

## 5. API

### 5.1 Publique (sans authentification)

| Méthode | Chemin | Description |
|---|---|---|
| `GET` | `/api/public/events/:slug` | Instantané (ETag, CORS `*`) |
| `POST` | `/api/public/events/:slug/devices` | `{deviceId, platform, pushToken?, favoriteSessionIds}` — idempotent |
| `DELETE` | `/api/public/events/:slug/devices/:deviceId` | Effacement des données de l'appareil |
| `GET` | `/api/public/events/:slug/calendar?ids=a,b` | `.ics` des favoris |
| `GET` | `/e/:slug/manifest.webmanifest` | Manifeste PWA par événement |

### 5.2 Organisateur (session)

`GET /api/events/:id/qr` (PNG 1024 px), `GET /api/events/:id/analytics` (CSV). Le reste passe par des Server Actions.

### 5.3 Internes

| Chemin | Fréquence | Auth |
|---|---|---|
| `POST /api/cron/push` | chaque minute | `Bearer CRON_SECRET` (comparaison à temps constant) |
| `POST /api/cron/archive` | quotidienne | idem |
| `POST /api/stripe/webhook` | — | signature Stripe |
| `GET /api/health` | sonde | — |

## 6. Sécurité et vie privée

| Sujet | Mesure |
|---|---|
| Comptes organisateurs | bcrypt 12, JWT HS256 en cookie HTTP-only (cf. ADR auth de Babelforge, même implémentation) |
| Accès | `requireEventAccess` dans chaque service ; non-membre → 404 ; événement archivé → lecture seule |
| Visiteurs | aucun compte, aucune donnée personnelle ; identifiant d'appareil aléatoire ; suppression possible |
| Enregistrement d'appareil | schéma zod strict (UUID, format de jeton Expo, 500 favoris max), favoris filtrés sur les sessions existantes, un appareil ne peut pas changer d'événement |
| Export CSV | neutralisation de l'injection de formules (`=`, `+`, `-`, `@`) |
| URL saisies | `http(s)` uniquement (logo, plan, exposants, photos) |
| Anti-spam | 10 annonces notifiées / jour / événement |
| Crons | secret partagé, comparaison à temps constant |

À ajouter avant ouverture : limitation de débit sur `/devices` et l'auth, CSP, hébergement des images (upload) plutôt que des URL externes.

## 7. Paiement

- Stripe Checkout `mode: payment`, un Price multi-devises (USD/EUR) par offre : `STRIPE_PRICE_COMMUNITY`, `STRIPE_PRICE_PRO`.
- Facture générée (`invoice_creation`), Stripe Tax, collecte du numéro de TVA (associations et sociétés européennes).
- Webhook `checkout.session.completed` / `async_payment_succeeded` avec `payment_status = paid` → montée d'offre ; jamais de rétrogradation par webhook ; idempotent.

## 8. Tests

| Paquet | Type | Contenu |
|---|---|---|
| `core` | unitaires (20) | DST Paris/New York/Tokyo, conflits (+ test de charge 3 000 sessions), now/next, diff, .ics (pliage UTF-8), CSV Excel FR, plans, favoris, schéma |
| `web` | intégration Postgres (16) | import CSV atomique, conflits, limites d'offre, isolation entre organisations, notifications ciblées via outbox, panne du fournisseur, appareils désinscrits, anti-spam, instantané et versions, appareils, analytics, webhook, archivage |
| `mobile` | unitaires (4) | client d'instantané : ETag, hors ligne, schéma incompatible, cache corrompu, saisie de code/lien |
| E2E | Playwright (manuel au MVP) | inscription → événement → import CSV → publication → favori visiteur → .ics → limite de salles → changement de salle → flux visiteur → 304 |
| Mobile | `expo export` | le bundle Android se construit (validation Metro + monorepo) |

```bash
pnpm test        # tous les paquets
```

## 9. Déploiement

| Composant | Recommandé |
|---|---|
| Web + API | Conteneur (Fly.io / Scaleway / Render), 2 instances pendant les événements |
| CDN | Cloudflare devant `/api/public/*` et `/_next/static/*` |
| Postgres | Neon ou Scaleway Managed (UE) |
| Crons | Planificateur de l'hébergeur ou GitHub Actions `schedule` appelant les routes avec `CRON_SECRET` |
| Mobile | EAS Build + EAS Submit ; `extra.apiBaseUrl` et `extra.eas.projectId` dans `app.json` |

Charge de référence : 20 000 appareils × 1 requête / 5 min ≈ 70 req/s, quasi intégralement des 304 ou des hits CDN.

### 9.1 Coûts estimés

| Poste | Lancement | 50 événements/an |
|---|---|---|
| Hébergement + BDD | ~30 $/mois | ~80 $/mois |
| Expo Push | gratuit | gratuit |
| Comptes développeur Apple + Google | 99 $/an + 25 $ | idem |
| Stripe | 2,9 % + 0,30 $ + 0,5 % Tax | idem |

## 10. Limites connues du MVP

- App mobile : validée par typecheck, tests unitaires et bundle Metro ; **non testée sur appareil réel** dans ce dépôt.
- Expo SDK 54 épinglé (cf. ADR 0003) : montée vers le SDK courant à planifier avant soumission aux stores.
- Images (logo, plan, photos) par URL externe ; pas d'upload.
- Pas de receipts Expo, pas de limitation de débit, pas de multi-organisation par utilisateur dans l'UI.
- Plan de salle en image statique (les coordonnées `mapX`/`mapY` des salles sont stockées mais pas encore affichées).
