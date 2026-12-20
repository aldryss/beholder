# ADR 0003 — Authentification email/mot de passe maison au MVP

- Statut : accepté (à réévaluer en V1)
- Date : 2026-12

## Contexte

Les bénévoles doivent rejoindre un projet en moins d'une minute depuis un lien Discord. Pas de fournisseur d'email branché au MVP.

## Décision

Email + mot de passe (bcrypt), session JWT signée dans un cookie HTTP-only, implémentés en ~60 lignes sans dépendance d'auth tierce.

## Conséquences

- Aucun service externe requis pour démarrer ; testable sans réseau.
- Manquent : vérification d'email, réinitialisation de mot de passe, OAuth. V1 : connexion Discord (OAuth) — le canal naturel de recrutement des bénévoles — et liens magiques par email. Migration possible vers Auth.js en conservant la table `User`.
- Révocation de session non granulaire (rotation de `AUTH_SECRET` = déconnexion globale). Acceptable au MVP.
