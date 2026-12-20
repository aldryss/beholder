# ADR 0002 — Notifications via une outbox persistée

- Statut : accepté
- Date : 2026-12

## Contexte

Le jour J, un changement de salle doit atteindre les visiteurs concernés même si le fournisseur de push est momentanément indisponible, et sans ralentir l'organisatrice qui modifie le programme depuis son téléphone.

## Décision

Les notifications sont écrites dans `PushMessage` **dans la transaction** qui modifie la session. Un cron (`/api/cron/push`, chaque minute) les envoie par lots via Expo Push, avec 3 tentatives et désactivation des appareils désinscrits.

## Conséquences

- Aucune perte en cas d'erreur d'envoi ; la modification et la notification sont atomiques.
- Latence de livraison ≤ 1 minute : acceptable pour un changement de programme.
- Expo Push mutualise APNs et FCM : pas de certificats à gérer au MVP. Dépendance à un tiers gratuit ; l'outbox permet de changer de fournisseur sans toucher au métier.
- Le ciblage se fait par favoris synchronisés anonymement : pas de compte visiteur.
