# ADR 0001 — Monolithe Next.js plutôt que front + API séparés

- Statut : accepté
- Date : 2026-12

## Contexte

Produit développé et maintenu par une seule personne. Besoin d'une UI riche (éditeur), d'une API publique minimale (CI) et de webhooks.

## Décision

Une seule application Next.js (App Router) : Server Components pour la lecture, Server Actions pour les mutations de l'UI, Route Handlers pour l'API publique et les webhooks. La logique métier vit dans `src/server/services`, appelable sans Next.

## Conséquences

- Un seul déploiement, un seul langage, types partagés de bout en bout.
- Les services étant découplés de Next, ils sont testés directement contre Postgres, et une API séparée reste extractible plus tard.
- Couplage au cycle de versions de Next : on épingle la majeure et on suit les notes de migration.
