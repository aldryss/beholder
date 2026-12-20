# Conflux — Spécifications fonctionnelles

> Version 0.1 — périmètre MVP + cible V1. Les éléments **[V1]** / **[V2]** sont hors MVP.

## 1. Vision

Conflux donne aux **conventions de 500 à 20 000 visiteurs** (manga, jeu vidéo, JDR, comics, SF, festivals de jeux) l'application que seules les grosses manifestations peuvent s'offrir : programme à jour, favoris, plan, exposants, et **notifications quand un panel change de salle ou d'horaire**.

Promesse : *« Votre tableur de programme devient une app pour vos visiteurs en un après-midi, pour le prix d'un stand. »*

### 1.1 Problème

| Acteur | Douleur actuelle |
|---|---|
| Organisateur | Programme en PDF ou Google Sheet, refait à chaque changement ; les visiteurs ont une version périmée |
| Organisateur | Les solutions d'app événementielle coûtent plusieurs milliers par an, ciblent le B2B corporate et demandent des semaines de configuration |
| Organisateur | Aucune donnée sur l'intérêt réel pour chaque panel → salles trop petites ou vides |
| Visiteur | Rate le panel de son invité préféré parce qu'il a changé de salle à 10 h |
| Visiteur | Le réseau mobile sature dans les halls : un site lourd ne charge pas |

### 1.2 Cible

- **Payeur** : association ou petite société organisatrice ; 1 à 5 bénévoles « programmation » ; budget outil 300 à 2 000 par édition.
- **Utilisateur final** : visiteurs (gratuit, sans compte).
- **Hors cible MVP** : billetterie, contrôle d'accès, salons B2B avec prise de rendez-vous.

### 1.3 Positionnement

- **Paiement par événement**, pas d'abonnement annuel : colle au rythme des conventions (1 à 3 éditions par an).
- **Hors ligne d'abord** : le programme complet est téléchargé une fois, l'app fonctionne sans réseau.
- **Sans compte visiteur** : favoris sur l'appareil ; aucune donnée personnelle collectée.
- International : interface en anglais, fuseau horaire par événement, prix USD/EUR, TVA gérée par Stripe.

## 2. Personas

**Camille — responsable programmation** (payeuse). Convention manga, 8 000 visiteurs, 2 jours, 6 salles, 140 panels. Le programme vit dans un Google Sheet partagé avec 4 bénévoles. Elle veut publier l'app 3 semaines avant et pouvoir corriger un horaire depuis son téléphone le jour J.

**Hugo — visiteur**. 19 ans, vient pour 3 doubleurs et un tournoi. Veut son planning perso, être prévenu si un panel bouge, trouver le stand de son artiste préféré.

**Nadia — présidente de l'association**. Veut savoir quels panels ont le plus intéressé pour la prochaine édition, et ne pas dépasser le budget.

## 3. Rôles

| Rôle | Portée | Droits |
|---|---|---|
| Owner | Organisation | Tout, dont paiement et suppression |
| Editor | Organisation | Créer/modifier les événements et leur contenu, publier les annonces |
| Visiteur | Public | Consulter, favoris locaux, notifications (opt-in) |

Une organisation regroupe plusieurs événements (éditions successives, plusieurs festivals).

## 4. Parcours

### 4.1 Mise en place (Camille, objectif < 2 h)

1. Inscription, création de l'organisation.
2. Création de l'événement : nom, dates, **fuseau horaire**, lieu.
3. Création des salles et des thématiques (tracks, avec couleur).
4. **Import CSV du programme** depuis son tableur (colonnes : titre, début, fin, salle, thématique, intervenants, description). Les salles, thématiques et intervenants inconnus sont créés automatiquement. Erreurs reportées ligne par ligne, rien n'est importé si une ligne est invalide.
5. Écran **conflits** : deux sessions dans la même salle au même moment, un intervenant à deux endroits.
6. Ajout des exposants, du plan, du logo et de la couleur.
7. Paiement de l'offre → publication. Lien public + QR code à imprimer.

### 4.2 Le jour J

- Camille déplace un panel de la salle A à la salle C. Les visiteurs qui l'avaient en favori reçoivent : *« Doublage VF : Q&A — moved to Room C, 14:00 »*.
- Elle publie une annonce : *« Séance de dédicaces de X avancée à 15 h »*, avec ou sans notification.
- Le panel est complet : elle coche « Full », un badge apparaît dans l'app.

### 4.3 Visiteur

1. Scanne le QR code → PWA (ou app mobile via lien profond).
2. Programme par jour, filtres par thématique et salle, recherche, vue « En ce moment / Ensuite ».
3. Étoile sur les sessions → onglet « Mon planning », export vers son agenda (.ics).
4. Exposants (recherche, catégories, stand), plan, annonces, flux des changements de programme.
5. Notifications : demandées à la première mise en favori, pas au lancement.

### 4.4 Après l'événement (Nadia)

Tableau de bord : nombre d'appareils, favoris par session (classement), répartition par thématique, sessions les plus suivies par salle (taux vs capacité). Export CSV. L'événement passe en archive 30 jours après la fin (consultable, non modifiable).

## 5. Fonctionnalités détaillées

### 5.1 Événement

Champs : nom, slug (URL), accroche, description, date de début et de fin (dates locales), fuseau IANA (ex. `Europe/Paris`), lieu, adresse, couleur d'accent, logo, image du plan.

Statuts : `DRAFT` → `PUBLISHED` → `ARCHIVED`. Un brouillon n'est visible que de l'organisation (aperçu disponible).

### 5.2 Programme

- Session : titre, description, début, fin, salle, thématique, intervenants (N), étiquettes, statut (`SCHEDULED` / `CANCELLED`), indicateur « complet ».
- Horaires saisis en **heure locale de l'événement**, stockés en UTC.
- Contrôles : fin > début, session dans les dates de l'événement (± 1 jour de tolérance pour les soirées), durée ≤ 24 h.
- **Détection de conflits** (avertissements, non bloquants) : chevauchement dans une même salle ; intervenant sur deux sessions qui se chevauchent.
- Changement d'horaire, de salle ou annulation d'une session **publiée** ⇒ entrée dans le flux des changements + notification aux appareils l'ayant en favori (offres avec notifications).

### 5.3 Import CSV

En-têtes reconnus (insensibles à la casse, FR/EN) :

| Champ | Alias acceptés | Obligatoire |
|---|---|:-:|
| title | titre | ✅ |
| date | jour | si `start` n'inclut pas la date |
| start | début, debut, heure | ✅ |
| end | fin | ✅ (ou `duration`) |
| duration | durée (minutes) | |
| room | salle | |
| track | thème, thématique, catégorie | |
| speakers | intervenants, invités (séparés par `;` ou `,`) | |
| description | | |
| tags | étiquettes (séparées par `;`) | |

Formats de date/heure : `2027-03-14 14:00`, `14/03/2027 14:00`, `14:00` + colonne date, `14h30`. Séparateur `,` ou `;` détecté automatiquement (Excel FR exporte en `;`).

Mode **remplacement** (supprime les sessions existantes) ou **ajout**. L'import est atomique.

### 5.4 Exposants

Nom, stand, catégorie, description, lien. Liste triable et filtrable côté visiteur.

### 5.5 Annonces

Titre, texte, option « envoyer une notification ». Ordre antéchronologique.

### 5.6 Notifications push

- Appareils enregistrés anonymement par événement (jeton push Expo + identifiant d'appareil aléatoire + liste des favoris).
- Envois via une **file d'attente persistée** (pas de perte si le fournisseur est indisponible ; 3 tentatives).
- Les jetons invalidés par Apple/Google sont désactivés automatiquement.
- Limite anti-spam : 10 annonces notifiées par jour et par événement.

### 5.7 Hors ligne

- Un instantané JSON complet de l'événement (versionné) est mis en cache par l'app et la PWA.
- Rafraîchissement à l'ouverture et toutes les 5 minutes en premier plan ; `ETag` → 304 si inchangé (quelques octets).
- Taille cible : < 300 Ko compressé pour 500 sessions.

### 5.8 Analytics

Uniquement agrégés et anonymes : appareils enregistrés, favoris par session, par thématique, par salle. Aucun traceur tiers.

## 6. Offres (paiement unique par événement)

| | Free | Community | Pro |
|---|---|---|---|
| Prix | 0 | 390 $ / 390 € | 990 $ / 990 € |
| Sessions | 40 | 400 | Illimitées |
| Salles | 3 | 25 | Illimitées |
| Exposants | 30 | 300 | Illimités |
| Notifications push | ❌ | ✅ | ✅ |
| Couleur et logo | ❌ (badge Conflux) | ✅ | ✅ |
| Analytics | ❌ | ✅ | ✅ + export CSV |
| App mobile en marque blanche | ❌ | ❌ | [V2] option +1 500 |
| Fréquentation indicative | < 300 | < 5 000 | 5 000 + |

- Paiement Stripe Checkout (paiement unique), TVA par Stripe Tax, facture automatique.
- Le paiement débloque les limites de l'offre **pour cet événement** jusqu'à son archivage.
- Monter en gamme = payer la différence [V1] ; au MVP, achat direct de l'offre supérieure.
- Remise « édition suivante » −20 % pour un événement dupliqué d'un événement payé [V1].

## 7. Exigences non fonctionnelles

- **Performance** : instantané public servi en < 100 ms depuis le cache ; PWA utilisable sur réseau 3G saturé une fois chargée.
- **Disponibilité** : 99,9 % pendant les jours d'événement ; l'app reste utilisable hors ligne en cas de panne serveur.
- **Charge** : 20 000 appareils × 1 requête/5 min = ~70 req/s, servies par le cache HTTP.
- **Vie privée** : pas de compte visiteur, pas d'email, pas de géolocalisation ; identifiant d'appareil aléatoire supprimable.
- **Accessibilité** : contrastes AA, navigation clavier dans la PWA, tailles de police système respectées dans l'app.
- **Langues** : interface en anglais ; contenu dans la langue de l'organisateur ; [V1] interface FR/ES/DE/JA.

## 8. Indicateurs

- Événements publiés / créés (cible > 50 %).
- Conversion Free → payant (cible 25 % : un événement réel dépasse vite 40 sessions).
- Taux d'adoption : appareils / visiteurs annoncés (cible 20 %).
- Réachat à l'édition suivante (cible 70 %).

## 9. Hors périmètre MVP

Billetterie, inscriptions aux ateliers avec jauge, file d'attente virtuelle, carte interactive vectorielle, messagerie visiteurs, multi-langue du contenu, apps en marque blanche publiées sous le compte de l'organisateur, intégrations (Sched, Google Sheets en synchro continue). Voir [roadmap.md](roadmap.md).
