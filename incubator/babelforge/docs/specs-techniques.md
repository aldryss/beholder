# Babelforge — Spécifications techniques

> Reflète l'état du code du MVP. Les décisions structurantes sont détaillées dans [`adr/`](adr/).

## 1. Vue d'ensemble

```
Navigateur ──► Next.js 16 (App Router)
               ├─ Server Components (pages, lecture)
               ├─ Server Actions (mutations depuis l'UI)
               ├─ Route Handlers /api/v1/* (CI, jeton Bearer)
               ├─ Route Handler /api/stripe/webhook
               │
               ├─ src/server/services/*  ← logique métier + contrôle d'accès (indépendante de Next)
               ├─ src/lib/*              ← logique pure (formats, QA, sync, plans, permissions)
               │
               ├─► PostgreSQL 16 (Prisma 6)
               ├─► Stockage objets (disque local en dev, S3 compatible en prod) — captures
               └─► Stripe (Checkout, Billing Portal, Tax, webhooks)
```

Monolithe unique, déployable en un seul conteneur. Aucune file de messages au MVP : les imports de 10 000 clés tiennent dans une transaction de quelques secondes.

### 1.1 Stack

| Couche | Choix | Version épinglée |
|---|---|---|
| Runtime | Node.js | 22 LTS |
| Framework | Next.js (App Router, Turbopack) | 16.x |
| UI | React, CSS natif (variables, clair/sombre) | 19.x |
| ORM | Prisma | 6.19 |
| Base | PostgreSQL | 16 |
| Validation | Zod | 4.x |
| Sessions | JWT HS256 via `jose`, cookie HTTP-only | 6.x |
| Mots de passe | `bcryptjs`, coût 12 | 3.x |
| Paiement | `stripe` | 23.x |
| Tests | Vitest | 3.x |
| Gestionnaire de paquets | pnpm | 10.x |

## 2. Organisation du code

```
prisma/
  schema.prisma          modèle de données
  migrations/            migrations SQL versionnées
  seed.ts                données de démo
src/
  lib/                   PUR : aucun accès réseau/BDD, importable côté client
    formats/             adaptateurs d'import/export (json, po, csv)
    qa.ts                contrôles qualité (aussi exécutés dans le navigateur)
    sync.ts              planification d'une ré-importation de la source
    plans.ts             limites des offres
    permissions.ts       matrice rôles × actions
    locales.ts           BCP 47, slug
  server/
    db.ts                client Prisma (singleton)
    auth.ts              hachage, signature/lecture de session (testable sans Next)
    session.ts           cookies Next (server-only)
    errors.ts            AppError + codes → statuts HTTP
    http.ts              conversion erreurs → réponses JSON / messages
    page-guard.ts        erreurs d'accès → 404 dans les pages
    storage.ts           interface Storage + driver disque + détection MIME par signature
    services/            un module par domaine, chaque fonction vérifie l'accès
  app/                   routes Next (pages, actions, API)
tests/
  unit/                  logique pure
  integration/           services contre une vraie base Postgres
```

Règle d'architecture : **toute vérification d'accès vit dans `services/`**, jamais uniquement dans l'UI. Les pages et les routes ne font que traduire HTTP ↔ appels de service.

## 3. Modèle de données

| Table | Rôle | Points notables |
|---|---|---|
| `User` | Compte | email unique (minuscules) |
| `Project` | Un jeu | `slug` unique, `plan`, `subscriptionStatus`, identifiants Stripe |
| `Membership` | Lien user ↔ projet | `role`, `locales[]` (vide = toutes), unique (projet, user) |
| `ProjectLocale` | Langues cibles | supprimer une langue **ne supprime pas** ses traductions |
| `StringKey` | Chaîne source | `version` incrémentée à chaque changement de texte, `archivedAt` (jamais de suppression), `position` (ordre du fichier) |
| `Translation` | Traduction (clé × langue) | `sourceVersion` ; **obsolète ⇔ `sourceVersion < StringKey.version`** |
| `TranslationRevision` | Historique | une ligne par enregistrement/relecture |
| `ApiToken` | Jeton CI | stocké en SHA-256, `prefix` affichable, `canWrite` |
| `Invite` | Lien d'invitation | jeton haché, `maxUses`, `expiresAt`, `revokedAt` |
| `StripeEvent` | Idempotence webhooks | id d'événement Stripe |

### 3.1 Obsolescence

L'obsolescence est **calculée**, jamais stockée : pas de mise à jour massive des traductions lors d'un ré-import, et aucune désynchronisation possible. Les requêtes qui en dépendent (liste de l'éditeur, statistiques) sont en SQL brut car Prisma ne compare pas deux colonnes.

Approuver une traduction ou la modifier remet `sourceVersion` à la version courante.

### 3.2 Index

- `StringKey(projectId, archivedAt, position)` : liste de l'éditeur et export.
- `Translation(stringKeyId, locale)` unique : jointure de l'éditeur.
- `Translation(locale, status)` : filtres « à relire ».

Volume cible MVP : 100 000 clés × 20 langues = 2 M de traductions par projet Studio, sans partitionnement.

## 4. Flux principaux

### 4.1 Import de la source

1. Lecture du fichier (≤ 10 Mo), retrait du BOM, détection du format (extension + contenu) si non fourni.
2. Parsing par l'adaptateur → `LocalizedEntry[]`. Erreurs de syntaxe → `VALIDATION` avec numéro de ligne.
3. `planSync(existant, entrant)` (pur, testé) → créations, changements de texte, changements de métadonnées, archivages.
4. Contrôle de la limite de clés **avant** toute écriture.
5. Application en une transaction ; pour les formats multi-langues, les traductions présentes sont importées *à relire* sans écraser l'existant.

### 4.2 Enregistrement d'une traduction

1. `requireAccess(slug, user, "translate", locale)` : appartenance, rôle, restriction de langue.
2. `runQa()` : les erreurs bloquent, les avertissements sont renvoyés.
3. Statut via `statusAfterSave()` ; upsert ; ligne d'historique.

Le module `qa.ts` est le même côté client (retour instantané) et côté serveur (source de vérité).

### 4.3 Export

Lecture des clés actives ordonnées, fusion avec les traductions de la/les langue(s), application du `fallback`, sérialisation. Un export de 20 000 clés est une requête + une sérialisation en mémoire (< 1 s mesuré en local sur 500 clés, linéaire).

## 5. API publique (v1)

Authentification : `Authorization: Bearer bf_…` (jeton de projet). Disponible sur Indie et Studio.

| Méthode | Chemin | Portée | Description |
|---|---|---|---|
| `GET` | `/api/v1/projects/:slug/export?locale=&format=&onlyApproved=&fallback=` | read | Fichier traduit. `locale=all` pour les CSV. |
| `POST` | `/api/v1/projects/:slug/import?fileName=&format=&archiveMissing=` | write | Corps = contenu brut du fichier source. Renvoie le rapport de synchronisation. |
| `GET` | `/api/health` | — | Vérifie la connexion BDD. |

Erreurs : `{"error": {"code", "message", "details?"}}` avec 401, 402 (limite d'offre), 403, 404, 409, 422.

Exemple GitHub Actions :

```yaml
- name: Pull translations
  run: |
    for l in fr de es; do
      curl -fsS -H "Authorization: Bearer ${{ secrets.BABELFORGE_TOKEN }}" \
        "https://app.babelforge.dev/api/v1/projects/my-game/export?locale=$l&format=po" -o "locale/$l.po"
    done
```

## 6. Sécurité

| Sujet | Mesure |
|---|---|
| Mots de passe | bcrypt coût 12 ; comparaison factice pour les emails inconnus (pas d'énumération par timing) |
| Sessions | JWT HS256 signé (`AUTH_SECRET` ≥ 32 car.), cookie `HttpOnly`, `SameSite=Lax`, `Secure` en prod, 30 jours |
| CSRF | Server Actions protégées nativement par Next (vérification d'origine) ; API v1 en Bearer uniquement |
| Contrôle d'accès | Systématique dans les services ; un non-membre reçoit 404 (pas de fuite d'existence) |
| Jetons API / invitations | 144 bits d'aléa, stockés hachés SHA-256, affichés une seule fois |
| Uploads | Taille bornée, type détecté par signature binaire (pas par le MIME client), clés de stockage aléatoires validées par regex (pas de traversée de chemin), captures servies uniquement aux membres |
| SQL brut | Paramètres liés ; les fragments dynamiques viennent d'une table fixe, jamais de l'utilisateur ; `LIKE` échappé |
| Redirections | `next` limité aux chemins relatifs (pas d'open redirect) |
| Webhooks | Signature Stripe vérifiée, idempotence par id d'événement |

À ajouter avant ouverture publique : limitation de débit (login, inscription, API) via le reverse proxy ou un store Redis, vérification d'email, en-têtes CSP.

## 7. Facturation

- Un **Price Stripe par offre et périodicité**, en multi-devises (`currency_options` USD/EUR) : 4 identifiants en variables d'environnement.
- Checkout en mode `subscription`, `automatic_tax` (Stripe Tax gère TVA UE/UK et sales tax US), collecte de numéro de TVA, codes promo.
- `projectId` transmis en `client_reference_id` et en métadonnées de l'abonnement.
- Webhooks traités : `checkout.session.completed`, `customer.subscription.created|updated|deleted`. L'état est toujours relu depuis l'objet abonnement (robuste à l'ordre d'arrivée).
- `past_due` conserve l'offre (délai de grâce Stripe) ; `canceled` repasse en FREE sans supprimer de données.

## 8. Tests

| Niveau | Outil | Couverture |
|---|---|---|
| Unitaires | Vitest | formats (aller-retour, cas limites, erreurs avec ligne), QA, sync, plans, permissions, locales |
| Intégration | Vitest + Postgres réel | parcours complet import → traduction → relecture → ré-import → export ; contrôle d'accès ; limites d'offre ; invitations ; jetons ; captures ; webhooks Stripe (objets simulés) |
| E2E | Playwright (script manuel au MVP) | inscription → projet → import → QA live → relecture → invitation restreinte → export |

Les tests d'intégration appliquent les migrations avec `prisma migrate deploy` et vident les tables entre chaque test ; ils **refusent de s'exécuter** si la base ne se termine pas par `_test`.

```bash
pnpm test        # 60 tests, ~10 s
```

## 9. Déploiement

### 9.1 Cible recommandée

| Composant | Option recommandée | Alternative |
|---|---|---|
| App | Conteneur sur Fly.io (région `cdg`) ou Scaleway Serverless Containers | Vercel (attention aux uploads > 4,5 Mo sur les fonctions) |
| Postgres | Neon (région UE) ou Scaleway Managed PostgreSQL | Supabase |
| Stockage | Cloudflare R2 ou Scaleway Object Storage (driver S3 à implémenter derrière `Storage`) | — |
| Emails [V1] | Resend / Postmark | — |
| Erreurs | Sentry | — |

Hébergement UE pour simplifier la conformité RGPD (clients mondiaux, données personnelles minimales).

### 9.2 Variables d'environnement

Voir [`.env.example`](../.env.example). `AUTH_SECRET` et `STRIPE_*` sont des secrets.

### 9.3 Mise en production

```bash
pnpm install --frozen-lockfile
pnpm db:deploy     # prisma migrate deploy
pnpm build && pnpm start
```

Stripe : créer 2 produits × 2 prix multi-devises, activer Stripe Tax, configurer le portail client, pointer le webhook sur `/api/stripe/webhook`.

### 9.4 Coûts d'infrastructure estimés

| Stade | Utilisateurs | Coût mensuel |
|---|---|---|
| Lancement | < 200 projets | ~25 $ (1 petite VM + Postgres géré entrée de gamme + stockage) |
| Traction | ~2 000 projets | ~120 $ |

Marge brute > 90 % dès le premier client payant.

## 10. Observabilité

- `/api/health` pour la sonde de disponibilité.
- Erreurs inattendues journalisées (`console.error`) et renvoyées en 500 génériques ; brancher Sentry en V1.
- Métriques produit (cf. specs fonctionnelles §8) calculables en SQL sur les tables existantes ; pas d'outil d'analytics tiers.

## 11. Limites connues du MVP

- Pas de pluriels (gettext `msgid_plural`, ICU) : seule la forme 0 est importée.
- Pas d'édition concurrente détectée : le dernier enregistrement gagne (l'historique permet de récupérer).
- Pas de limitation de débit applicative.
- Stockage local des captures : à remplacer par le driver S3 avant tout déploiement multi-instance.
- Pas de vérification d'email ni de réinitialisation de mot de passe (V1, nécessite un fournisseur d'email).
