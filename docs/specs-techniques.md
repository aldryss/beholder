# Slabsense — Spécifications techniques

> Reflète l'état du code du MVP. Décisions structurantes : [`adr/`](adr/).

## 1. Architecture

```
Navigateur ──► web/ (Next.js 16, TypeScript)
               ├─ pages + Server Actions
               ├─ src/lib/grading/   ← modèle de note + espérance de gain (pur, testé)
               ├─ src/server/services/ cartes, crédits, soumissions, paiement
               │
               ├──HTTP (jeton partagé)──► vision/ (Python 3.13, FastAPI, OpenCV)
               │                          mesures objectives uniquement
               ├─► PostgreSQL 16 (Prisma 6)
               ├─► Stockage des photos (disque local en dev, S3 en prod)
               └─► Stripe (paiement unique, Tax)
```

**Séparation clé** : le worker Python **mesure** (géométrie, couleurs) ; l'application TypeScript **interprète** (seuils, probabilités, argent). Les mesures brutes sont stockées ; la note et la recommandation sont **recalculées à chaque affichage** avec le modèle courant. Une amélioration du modèle s'applique donc à tout l'historique sans re-analyser les photos (et sans consommer de crédit).

## 2. Worker de vision (`vision/`)

### 2.1 Pipeline

1. **Décodage** (JPEG/PNG/WebP, ≤ 12 Mo, redimensionné à 3 000 px max).
2. **Détection de la carte** : contours Canny dilatés + seuillage d'Otsu (et son inverse) → quadrilatères convexes ; repli sur le rectangle d'aire minimale **uniquement** si le contour remplit ≥ 85 % de ce rectangle (coins arrondis) ; filtre de ratio 63:88 ± 0,08 ; vérification que la zone se distingue de son entourage (sinon : bruit, pas de carte).
3. **Redressement** perspective vers 630 × 880 px (10 px/mm), orientation portrait forcée.
4. **Qualité** : variance du Laplacien (flou < 60), part de pixels saturés peu colorés (reflets > 3 %), largeur de la carte dans la photo (< 500 px = basse résolution).
5. **Centrage** : sur chaque côté, profil de couleur Lab moyenné sur les 60 % centraux du bord :
   - localisation du **bord physique** de la carte (plus fort saut de couleur dans les 16 premiers pixels), car le quadrilatère détecté inclut souvent quelques pixels de fond ;
   - couleur de référence de la bordure juste après ce bord ;
   - ligne intérieure = premier écart persistant (4 px) au-delà d'un seuil adaptatif ;
   - rejet si la « bordure » n'est pas uniforme (écart-type Lab > 14 : illustration pleine carte) ou trop large (> 20 % de la carte) ;
   - conversion en mm sur la taille mesurée de la carte (pas celle du canevas).
6. **Usure** : part de pixels quasi blancs, peu saturés et éloignés de la couleur de la bordure, dans la bande extérieure de 1 mm des 4 coins (patchs 5 mm, en L) et des 4 bords. Marquée **non fiable** sur les bordures blanches ou argentées.

### 2.2 API

| Méthode | Chemin | Entrée | Sortie |
|---|---|---|---|
| `GET` | `/health` | — | `{status, modelVersion}` |
| `POST` | `/analyze` | multipart `front` (requis), `back` ; en-tête `x-worker-token` | `{modelVersion, front: Side, back: Side \| null}` |

`Side = {cardFound, quality, centering \| null, wear}` — schéma validé côté web par zod (`src/lib/grading/measurements.ts`). Service interne, non exposé publiquement, comparaison du jeton à temps constant.

### 2.3 Précision mesurée

Sur images synthétiques (rotation, perspective, compression JPEG) : ratios de centrage à **±2 points**, largeurs à **±0,25 mm**. Validation de bout en bout : vérité terrain 3,0 / 4,0 mm → mesuré 2,94 / 3,95 mm (57/43). Une validation sur photos réelles annotées est la première tâche de la V1.

## 3. Modèle de note `heuristic-v0` (`web/src/lib/grading/model.ts`)

| Étape | Règle |
|---|---|
| Plafond centrage | premier seuil de la société satisfait par le pire axe, recto **et** verso |
| Proche d'un seuil | si (mesure − 1,5 pt) franchit le seuil supérieur : +15 % de probabilité sur la note au-dessus |
| Plafond usure | pire coin, ou pire bord × 2 : ≤ 1 % → 10 ; ≤ 3 % → 9 ; ≤ 7 % → 8 ; ≤ 15 % → 7 ; ≤ 30 % → 6 ; sinon 5 |
| Défauts déclarés | pli → 5 ; taches/bosses → 6 ; rayures → 8 ; lignes d'impression → 9 |
| Confiance | haute : recto + verso mesurés, aucun problème photo, usure fiable ; moyenne : ≤ 1 problème ; basse sinon |
| Distribution | haute : 55 / 25 / 8 % (note, −1, −2) ; moyenne : 45 / 30 / 12 % ; basse : 35 / 30 / 17 % ; +5 % au-dessus si < 10 ; reste sur −3 |

Les seuils de centrage des sociétés (`companies.ts`) sont des **approximations des standards publiés**, à vérifier. Le modèle est volontairement lisible : chaque note s'accompagne de ses facteurs limitants.

**Calibration** : chaque `Outcome` stocke la note obtenue, la note prédite et la version du modèle. V1 : ajustement des seuils d'usure et des spreads par société sur ces données (consentement requis), puis modèle appris quand ~2 000 retours seront disponibles.

## 4. Décision économique (`web/src/lib/grading/ev.ts`)

Montants entiers en centimes. Fonctions pures : `priceForGrade`, `declaredValue`, `pickTier`, `evaluate`, `bestOption`, `evaluateBatch`. Règles détaillées dans les specs fonctionnelles §4.3.

Résultats possibles : `SUBMIT`, `BORDERLINE`, `KEEP_RAW`, `NEED_PRICES` (aucun prix noté saisi), `NEED_FEE` (aucun niveau public n'accepte la valeur déclarée : demander un devis). `bestOption` ignore les deux derniers.

## 5. Tarifs des sociétés

`web/src/lib/grading/companies.ts` contient pour PSA, BGS, CGC, SGC : seuils de centrage, niveaux de service (frais, plafond de valeur déclarée, délai), date `feesAsOf` et indicateur `feesVerified`.

> ⚠️ Les tarifs fournis sont des **exemples datés** (`feesVerified: false`). Les sociétés les modifient plusieurs fois par an. Avant la mise en production : vérification manuelle, puis passage en table administrable (V1) avec alerte si `feesAsOf` a plus de 60 jours. Tant que `feesVerified` est faux, chaque résultat affiche un avertissement.

## 6. Données

| Table | Rôle |
|---|---|
| `User` | compte, **solde de crédits en cache**, réglages de décision (devise, frais de vente, port, gain minimal), consentement |
| `CreditEntry` | **registre** des crédits (bonus, achat, analyse, remboursement) ; `stripeSessionId` unique |
| `Card` | carte, valeur brute, défauts déclarés |
| `CardImage` | photos (clé de stockage) |
| `Analysis` | réponse brute du worker (JSON) + version du worker |
| `GradedPrice` | prix vendus par (société, note) |
| `Outcome` | note obtenue + prédiction et version du modèle au moment de la saisie |
| `Submission`, `SubmissionCard` | envois groupés |
| `StripeEvent` | idempotence |

### 6.1 Crédits

- Débit par `UPDATE … WHERE credits >= 1` conditionnel dans une transaction : **le solde ne peut pas devenir négatif**, même avec des analyses simultanées (testé : 6 analyses concurrentes avec 3 crédits → 3 réussissent).
- Remboursement automatique si le worker échoue ou ne trouve pas de carte ; la carte créée est alors supprimée.
- Achat : crédité une seule fois par session de paiement (double garde : id d'événement Stripe et id de session sur le registre).

## 7. Sécurité et vie privée

| Sujet | Mesure |
|---|---|
| Comptes | bcrypt 12, session JWT HS256 en cookie HTTP-only (même implémentation que Babelforge) |
| Photos | type vérifié par signature binaire, ≤ 12 Mo, servies uniquement au propriétaire, clés aléatoires |
| Worker | réseau interne, jeton partagé, taille d'upload bornée, refus des images illisibles |
| Isolation | chaque service vérifie la propriété ; une carte d'autrui → 404 |
| Consentement | `trainingConsent` désactivé par défaut |

## 8. Tests

| Suite | Nombre | Contenu |
|---|---|---|
| `vision/` pytest | 19 | détection (rotation, perspective, paysage, bruit), centrage paramétré, full art et faible contraste → non mesurable, blanchiment, bordures blanches, qualité photo, API (jeton, recto/verso, image illisible, pas de carte) |
| `web/` unitaires | 16 | plafonds, distribution, proximité de seuil, confiance, prix interpolés, valeur déclarée, choix du niveau, recommandations dont `NEED_FEE` et « ticket de loterie », lots |
| `web/` intégration Postgres | 11 | crédits (épuisement, remboursements, concurrence), refus de non-images, vue de décision, défauts, ré-analyse, confidentialité, précision, soumissions, packs Stripe |
| E2E | manuel | worker Python réel + app Next + navigateur : inscription → analyse → prix → verdict |

Images de test **synthétiques à géométrie connue** (`vision/tests/synthetic.py`) : chaque assertion compare à une vérité terrain exacte.

## 9. Déploiement

| Composant | Recommandé |
|---|---|
| Web | conteneur Node 22 (Fly.io / Scaleway / Render) |
| Vision | conteneur Python (`vision/Dockerfile`), 1 vCPU / 1 Go suffit (~1 s par analyse), réseau privé avec le web |
| Postgres | Neon / Scaleway Managed |
| Photos | bucket S3 compatible (driver à brancher derrière l'interface `Storage`) |

Local : `docker compose up` (Postgres + worker) puis `pnpm dev` dans `web/`.

Coût marginal d'une analyse : ~0,001 $ de calcul. Marge brute > 95 % sur les packs.

## 10. Limites connues du MVP

- Validation de la vision sur images synthétiques et un test de bout en bout ; **pas encore sur un corpus de photos réelles annotées**.
- Pas d'analyse de surface (déclarative uniquement), pas de demi-notes.
- Tarifs des sociétés : exemples non vérifiés.
- Prix des exemplaires notés saisis à la main.
- Stockage local des photos à remplacer par S3 avant un déploiement multi-instance.
