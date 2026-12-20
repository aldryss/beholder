# Babelforge — Spécifications fonctionnelles

> Version 0.1 — périmètre MVP + cible V1. Les éléments marqués **[V1]** ou **[V2]** sont hors MVP.

## 1. Vision

Babelforge permet à un développeur de jeu indépendant de **traduire son jeu dans 5 à 20 langues avec une communauté de bénévoles**, sans payer un outil pensé pour des équipes SaaS de 50 personnes.

Promesse en une phrase : *« Ton fichier de textes entre, des traducteurs bénévoles travaillent avec le contexte du jeu sous les yeux, un fichier propre ressort dans ton build. »*

### 1.1 Problème

| Douleur | Situation actuelle |
|---|---|
| Les outils pros (Crowdin, Lokalise, Phrase) sont chers et complexes | Facturation par siège ou par mot, interfaces pensées pour des équipes produit |
| Les bénévoles traduisent sans contexte | Une ligne « Back » peut être *Retour* (menu) ou *Dos* (armure) ; les erreurs ne sont vues qu'en jeu |
| Les limites de place de l'UI ne sont pas connues des traducteurs | L'allemand casse les boutons, découvert en QA ou par les joueurs |
| Une mise à jour du jeu modifie des textes source | Personne ne sait quelles traductions sont devenues obsolètes |
| Les placeholders (`{player}`, `%d`) sont cassés par les traducteurs | Crash ou texte corrompu en jeu |
| La gestion se fait sur Google Sheets + Discord | Conflits d'édition, pas de relecture, pas d'historique |

### 1.2 Cible

- **Primaire** : développeur solo ou studio de 2 à 10 personnes, jeu commercial sur Steam/itch.io/consoles, moteur Unity, Godot, GameMaker ou moteur maison, avec une communauté Discord.
- **Secondaire** : traducteurs bénévoles (ne paient jamais), relecteurs de confiance.
- **Hors cible** : studios AA/AAA (ils ont des LSP), applications non-jeu.

### 1.3 Positionnement

- Tarification **par jeu**, pas par siège : les bénévoles sont illimités sur les plans payants.
- Fonctionnalités spécifiques au jeu vidéo : contexte visuel, limites de caractères, vérification des placeholders et balises de rich text, formats des moteurs de jeu.
- International dès le lancement : interface en anglais, prix en USD et EUR, TVA gérée automatiquement.

## 2. Personas

**Maya — dev solo** (persona payeur). Sort un roguelike sur Godot. 2 400 chaînes. Veut 8 langues pour la sortie. A 3 000 membres sur Discord dont une vingtaine se proposent pour traduire. Budget outillage : < 30 $/mois. Ne veut pas passer plus d'une heure par semaine sur la gestion des traductions.

**Lukas — traducteur bénévole**. Fan du jeu, traduit en allemand le soir. Veut voir où le texte apparaît, savoir combien de place il a, et ne pas avoir à créer un compte compliqué.

**Inès — relectrice**. Traductrice pro, relit le français par amitié pour le studio. Veut une file des traductions à valider et pouvoir corriger directement.

## 3. Rôles et permissions

| Action | Owner | Manager | Reviewer | Translator |
|---|:-:|:-:|:-:|:-:|
| Gérer facturation, supprimer le projet | ✅ | | | |
| Importer/exporter, gérer les langues, inviter | ✅ | ✅ | | |
| Gérer les jetons d'API | ✅ | ✅ | | |
| Éditer contexte, limite de caractères, capture d'une chaîne | ✅ | ✅ | | |
| Traduire | ✅ | ✅ | ✅ | ✅ |
| Approuver / rejeter une traduction | ✅ | ✅ | ✅ | |

- Un membre Reviewer ou Translator peut être **restreint à une liste de langues** (ex. Lukas : `de` uniquement). Liste vide = toutes les langues.
- Un projet a exactement un Owner.

## 4. Parcours principaux

### 4.1 Onboarding du dev (objectif : premier export < 10 minutes)

1. Inscription (email + mot de passe).
2. Création du projet : nom, langue source (BCP 47, ex. `en`), langues cibles.
3. Import du fichier source (glisser-déposer). Le format est détecté automatiquement.
4. Écran de résultat d'import : *N clés ajoutées*.
5. Invitation des bénévoles : génération d'un lien d'invitation par rôle et par langue, à coller sur Discord.
6. Export : téléchargement manuel ou commande `curl` prête à copier pour la CI.

### 4.2 Traduction (Lukas)

1. Clique sur le lien d'invitation, crée un compte, arrive directement sur l'éditeur de sa langue.
2. Filtre par défaut : **À traduire** (non traduites + obsolètes).
3. Pour chaque chaîne, il voit : texte source, clé, description/contexte, capture d'écran si disponible, compteur de caractères avec limite, placeholders détectés.
4. Il saisit la traduction. Les **contrôles qualité** s'affichent en direct (placeholder manquant, limite dépassée…).
5. Enregistrement → statut *À relire*. Les erreurs bloquantes empêchent l'enregistrement ; les avertissements non.

### 4.3 Relecture (Inès)

1. Filtre **À relire**.
2. Elle approuve, corrige puis approuve, ou rejette (retour en brouillon).
3. Une traduction modifiée après approbation repasse *À relire*, sauf si c'est un Reviewer qui la modifie.

### 4.4 Mise à jour du jeu (Maya, patch 1.1)

1. Ré-import du fichier source.
2. Rapport de synchronisation : ajoutées / modifiées / inchangées / retirées.
3. Les traductions des clés modifiées passent **obsolètes** : elles restent exportées (mieux vaut l'ancienne traduction que rien) mais remontent en tête du filtre *À traduire*.
4. Les clés absentes du nouveau fichier sont **archivées** (option cochée par défaut), jamais supprimées : leurs traductions sont restaurées si la clé revient.

### 4.5 Intégration continue

```bash
curl -H "Authorization: Bearer $BABELFORGE_TOKEN" \
  "https://app.babelforge.dev/api/v1/projects/my-game/export?locale=fr&format=json-flat" -o fr.json
```

Un jeton peut être `read` (export) ou `write` (export + import source).

## 5. Fonctionnalités détaillées

### 5.1 Formats supportés (MVP)

| Format | Id | Import source | Import traductions | Export |
|---|---|:-:|:-:|:-:|
| JSON plat `{"key": "text"}` | `json-flat` | ✅ | ✅ | ✅ |
| JSON imbriqué (i18next, Unity JSON) | `json-nested` | ✅ | ✅ | ✅ |
| Gettext PO (Godot, GameMaker, moteurs maison) | `po` | ✅ | ✅ | ✅ |
| CSV Godot (`keys,en,fr,…`) | `csv-godot` | ✅ | ✅ (multi-langues) | ✅ (multi-langues) |
| CSV Unity Localization (`Key,Id,Shared Comments,English(en),…`) | `csv-unity` | ✅ | ✅ (multi-langues) | ✅ (multi-langues) |
| XLIFF 1.2 / 2.0 | — | [V1] | [V1] | [V1] |
| Ren'Py, Yarn Spinner, Ink | — | [V2] | [V2] | [V2] |

Règles communes :
- Encodage UTF-8 (BOM toléré et retiré à l'import).
- PO : `msgctxt` est intégré à la clé (`ctxt\u0004msgid`), les commentaires extraits `#.` deviennent la description, les formes plurielles sont [V1].
- JSON imbriqué : les clés sont aplaties avec `.` ; un nœud ne peut pas être à la fois feuille et objet (erreur explicite).
- Taille maximale d'un fichier importé : 10 Mo.

### 5.2 Synchronisation de la source

- Chaque clé a une **version** incrémentée quand son texte source change.
- Chaque traduction mémorise la version source sur laquelle elle a été faite. `traduction.sourceVersion < clé.version` ⇒ **obsolète**.
- Ré-import d'une clé archivée : désarchivage, version incrémentée si le texte a changé.

### 5.3 Contrôles qualité

| Contrôle | Gravité | Détail |
|---|---|---|
| Placeholder manquant ou en trop | Erreur | `{name}`, `{0}`, `%s`, `%d`, `%1$s`, `%%` ignoré, `{{var}}` |
| Balise rich text déséquilibrée | Erreur | `<b>`, `<color=#fff>`, `[b]` BBCode : même multiensemble de balises que la source |
| Limite de caractères dépassée | Erreur | Compte en graphèmes (un emoji = 1) |
| Traduction vide | Erreur | |
| Retours à la ligne différents | Avertissement | Nombre de `\n` |
| Espaces de début/fin différents | Avertissement | |
| Identique à la source | Avertissement | Sauf si la source fait ≤ 3 caractères |
| Ponctuation finale différente | Avertissement | `.`, `!`, `?`, `:`, `…` |

### 5.4 Contexte de jeu

- **Description** libre par clé (importée depuis PO/CSV Unity ou saisie).
- **Limite de caractères** par clé (saisie manuelle ; import via CSV en [V1]).
- **Capture d'écran** par clé : upload PNG/JPEG/WebP ≤ 2 Mo. [V1] : une capture partagée par plusieurs clés avec zones surlignées.

### 5.5 Export

Options : `locale`, `format`, `onlyApproved` (défaut : non), `fallback` :
- `source` (défaut) : texte source si pas de traduction — le jeu reste jouable ;
- `empty` : chaîne vide ;
- `omit` : clé absente du fichier (laisse le moteur gérer son propre fallback).

Les traductions obsolètes sont exportées.

### 5.6 Progression

Par langue : total, traduites, approuvées, obsolètes, pourcentage. Affichées sur le tableau de bord du projet.

### 5.7 Invitations

- Lien d'invitation : rôle + restriction de langues, expiration 14 jours, utilisable par N personnes (défaut 50), révocable.
- [V1] Invitation nominative par email.

## 6. Offres et monétisation

| | Free | Indie | Studio |
|---|---|---|---|
| Prix mensuel | 0 | 19 $ / 19 € | 49 $ / 49 € |
| Prix annuel | — | 190 $ / 190 € | 490 $ / 490 € |
| Clés source | 500 | 10 000 | 100 000 |
| Langues cibles | 2 | 15 | Illimitées |
| Membres | 5 | Illimités | Illimités |
| Accès API / CI | ❌ | ✅ | ✅ |
| Captures d'écran | ❌ | ✅ | ✅ |
| Traduction automatique suggérée | ❌ | [V1] 50k car./mois | [V1] 500k car./mois |

- Abonnement **rattaché à un projet** (un jeu = un abonnement).
- Dépassement de limite : l'action est refusée avec un message explicite et un lien vers la mise à niveau. Aucun blocage des données existantes lors d'une rétrogradation : le projet passe en lecture seule pour les ajouts.
- Paiement via Stripe Checkout, TVA/sales tax calculée par Stripe Tax, portail client Stripe pour factures et résiliation.
- Free est un vrai plan (petits jeux, jams) et sert d'acquisition.

## 7. Exigences non fonctionnelles

- **Performance** : éditeur fluide jusqu'à 20 000 clés (pagination serveur, 50 clés par page) ; export de 20 000 clés < 2 s.
- **Disponibilité** : 99,5 % (pas de besoin temps réel critique).
- **Sécurité** : mots de passe hachés bcrypt, sessions en cookie HTTP-only signé, jetons d'API stockés hachés (SHA-256) et affichés une seule fois, contrôle d'accès vérifié côté serveur sur chaque action.
- **RGPD / vie privée** : hébergement UE, export et suppression du compte, aucun traceur publicitaire. Les bénévoles ne fournissent qu'un email et un pseudo.
- **Accessibilité** : éditeur utilisable au clavier (Tab / Ctrl+Entrée pour enregistrer).
- **Internationalisation de l'interface** : anglais au lancement, chaînes d'interface externalisées ; Babelforge sera traduit… avec Babelforge.

## 8. Indicateurs de succès

- Activation : % de projets avec un premier export dans les 24 h (cible > 40 %).
- Engagement : traductions enregistrées par projet actif / semaine.
- Conversion Free → payant à 60 jours (cible 6 %).
- Churn mensuel payant (cible < 4 %).

## 9. Hors périmètre MVP

Traduction automatique, mémoire de traduction, glossaire, commentaires/discussions par chaîne, pluriels ICU, intégration GitHub (PR automatiques), plugin Unity/Godot, SSO, comptes organisation multi-projets avec facturation groupée. Voir [roadmap.md](roadmap.md).
