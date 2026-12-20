# ADR 0001 — Monorepo avec un paquet `core` partagé en source

- Statut : accepté
- Date : 2026-12

## Contexte

Trois clients (back-office, PWA, app mobile) manipulent les mêmes notions délicates : heures locales d'un événement, regroupement par jour, conflits, format de l'instantané public. Une divergence entre clients = un visiteur qui rate un panel.

## Décision

Monorepo pnpm avec `packages/core` en TypeScript pur, sans dépendance de plateforme, consommé directement en source par Next.js (`transpilePackages`) et Metro (`watchFolders`). Le schéma de l'instantané est un schéma zod partagé : le serveur le produit, les clients le valident.

## Conséquences

- Une seule implémentation testée (20 tests) pour tous les clients.
- Pas d'étape de build ni de publication npm du paquet.
- `core` ne doit jamais importer de module Node ou React Native : à faire respecter en revue (lint d'imports en V1).
