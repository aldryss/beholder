# ADR 0002 — Obsolescence calculée par numéro de version

- Statut : accepté
- Date : 2026-12

## Contexte

Quand le texte source d'une chaîne change, toutes ses traductions doivent être signalées comme obsolètes. Un projet Studio peut avoir 2 millions de traductions.

## Options

1. Booléen `stale` sur `Translation`, mis à jour à chaque ré-import.
2. Comparer un hash du texte source mémorisé sur la traduction.
3. **Compteur `version` sur la clé, `sourceVersion` sur la traduction.**

## Décision

Option 3. `stale ⇔ translation.sourceVersion < key.version`.

## Conséquences

- Ré-import en O(clés modifiées), aucune écriture sur les traductions.
- Impossible d'avoir un état incohérent.
- Les requêtes de filtre utilisent du SQL brut (comparaison de deux colonnes), centralisé dans `strings.ts` et `projects.ts`.
- Revenir au texte d'origine incrémente quand même la version (assumé : le traducteur revérifie en un clic).
